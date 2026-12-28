// Gets the list of activities out of the file Strava sends.
//
// It's a zip with the user's whole account in it: messages, photos, routes.
// This finds activities.csv in the zip's table of contents and reads only
// that part, so nothing else is opened or leaves the browser.

// The end record is 22 bytes, then a comment of up to 65,535.
const MAX_END_SIZE = 22 + 65_535;

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;

// Larger zips keep their real numbers elsewhere, and these in their place.
const TOO_LARGE = 0xffffffff;

const NO_LIST =
  "There's no list of activities in that file. Pick the zip from Strava, or activities.csv from inside it.";
const UNZIP_FIRST =
  "The app couldn't open that zip. Open it yourself, then pick activities.csv from inside it.";

async function view(blob: Blob): Promise<DataView> {
  return new DataView(await blob.arrayBuffer());
}

// Where activities.csv is in the zip.
async function findList(zip: File) {
  const end = await view(zip.slice(-MAX_END_SIZE));
  let at = end.byteLength - 22;
  while (at >= 0 && end.getUint32(at, true) !== END_SIGNATURE) at--;
  if (at < 0) throw new Error(NO_LIST);

  const size = end.getUint32(at + 12, true);
  const start = end.getUint32(at + 16, true);
  if (size === TOO_LARGE || start === TOO_LARGE) throw new Error(UNZIP_FIRST);

  const contents = await view(zip.slice(start, start + size));
  for (let entry = 0; entry + 46 <= contents.byteLength; ) {
    if (contents.getUint32(entry, true) !== ENTRY_SIGNATURE) break;
    const nameLength = contents.getUint16(entry + 28, true);
    const name = new TextDecoder().decode(
      new Uint8Array(contents.buffer, entry + 46, nameLength)
    );
    // At the top, or in the one folder that holds everything.
    if (/^([^/]+\/)?activities\.csv$/.test(name) && !name.startsWith("__MACOSX")) {
      return {
        method: contents.getUint16(entry + 10, true),
        size: contents.getUint32(entry + 20, true),
        start: contents.getUint32(entry + 42, true),
      };
    }
    entry +=
      46 +
      nameLength +
      contents.getUint16(entry + 30, true) +
      contents.getUint16(entry + 32, true);
  }
  throw new Error(NO_LIST);
}

async function readZip(zip: File): Promise<string> {
  const list = await findList(zip);
  if (list.size === TOO_LARGE || list.start === TOO_LARGE) {
    throw new Error(UNZIP_FIRST);
  }

  // A short header with the name sits in front of the data.
  const header = await view(zip.slice(list.start, list.start + 30));
  const start =
    list.start + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const data = zip.slice(start, start + list.size);

  if (list.method === 0) return data.text();
  if (list.method !== 8) throw new Error(UNZIP_FIRST);
  return new Response(
    data.stream().pipeThrough(new DecompressionStream("deflate-raw"))
  ).text();
}

export async function readActivityList(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith(".csv")) return file.text();

  try {
    return await readZip(file);
  } catch (err) {
    if (err instanceof Error && [NO_LIST, UNZIP_FIRST].includes(err.message)) {
      throw err;
    }
    // Such as a zip that's cut short.
    throw new Error(UNZIP_FIRST);
  }
}
