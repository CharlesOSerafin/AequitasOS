import SwiftUI

struct ContentView: View {
    private static let builtInHost =
        Bundle.main.object(forInfoDictionaryKey: "ServerHost") as? String ?? "localhost:3002"

    /// Only set when the address is changed in the app. Empty means built-in.
    @AppStorage("serverHost") private var savedHost = ""
    @State private var draftHost = ""
    @State private var failed = false
    @State private var attempt = 0
    @State private var pageColor = Color(uiColor: .systemBackground)

    private var host: String { savedHost.isEmpty ? Self.builtInHost : savedHost }

    var body: some View {
        ZStack {
            pageColor.ignoresSafeArea()
            if failed {
                connectionHelp
            } else if let url = URL(string: "http://\(host)") {
                WebView(url: url, pageColor: $pageColor) {
                    draftHost = host
                    failed = true
                }
                .id("\(host)-\(attempt)")
            }
        }
    }

    private var connectionHelp: some View {
        Form {
            Section {
                Text("Can't reach your Mac").font(.title2.bold())
                Text("Check that your Mac is awake, both devices are on your home Wi-Fi, and the backend and phone server are running.")
                Text("Also check that Settings > Apps > AequitasOS > Local Network is on.")
            }
            Section("Mac address") {
                TextField("name.local:3002", text: $draftHost)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                Button("Try again", action: retry)
            }
        }
    }

    private func retry() {
        let entered = draftHost
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "http://", with: "")
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard URL(string: "http://\(entered)")?.host() != nil else { return }
        savedHost = entered == Self.builtInHost ? "" : entered
        attempt += 1
        failed = false
    }
}
