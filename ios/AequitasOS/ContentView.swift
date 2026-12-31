import SwiftUI

struct ContentView: View {
    private static let builtInHost =
        Bundle.main.object(forInfoDictionaryKey: "ServerHost") as? String ?? "localhost:3002"

    /// Only set when the address is changed in the app. Empty means built-in.
    @AppStorage("serverHost") private var savedHost = ""
    @State private var draftHost = ""
    @State private var ready = false
    @State private var failure: String?
    @State private var attempt = 0
    @State private var pageColor = Color(uiColor: .systemBackground)

    private var host: String { savedHost.isEmpty ? Self.builtInHost : savedHost }

    var body: some View {
        ZStack {
            pageColor.ignoresSafeArea()
            if let failure {
                connectionHelp(failure)
            } else if let url = URL(string: "http://\(host)") {
                WebView(url: url, pageColor: $pageColor, onReady: { ready = true }) { reason in
                    draftHost = host
                    failure = reason
                }
                .id("\(host)-\(attempt)")
                // The page keeps its own distance from the home bar.
                .ignoresSafeArea(.container, edges: .bottom)
                if !ready {
                    ProgressView("Connecting to your Mac…")
                }
            }
        }
    }

    private func connectionHelp(_ reason: String) -> some View {
        Form {
            Section {
                Text("Can't reach your Mac").font(.title2.bold())
                Text("Check that your Mac is awake, both devices are on your home Wi-Fi, and the backend and phone server are running.")
                Text("Also check that Settings > Apps > Argo > Local Network is on.")
                Text(reason).font(.footnote).foregroundStyle(.secondary)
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
        ready = false
        failure = nil
    }
}
