import SwiftUI
import WebKit
import os

private let log = Logger(subsystem: "com.charlesoserafin.AequitasOS", category: "web")

struct WebView: UIViewRepresentable {
    let url: URL
    @Binding var pageColor: Color
    let onReady: () -> Void
    let onFailure: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let webView = WKWebView()
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .clear

        let refresh = UIRefreshControl()
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        context.coordinator.watchColor(of: webView)
        webView.load(URLRequest(url: url, timeoutInterval: 15))
        context.coordinator.waitForContent(in: webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        coordinator.contentCheck?.cancel()
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let parent: WebView
        private weak var webView: WKWebView?
        private var colorObservation: NSKeyValueObservation?
        fileprivate var contentCheck: Task<Void, Never>?

        init(_ parent: WebView) { self.parent = parent }

        /// Matches the strips around the notch and home bar to the page.
        func watchColor(of webView: WKWebView) {
            self.webView = webView
            colorObservation = webView.observe(\.underPageBackgroundColor) { [weak self] webView, _ in
                guard let color = webView.underPageBackgroundColor else { return }
                DispatchQueue.main.async { self?.parent.pageColor = Color(uiColor: color) }
            }
        }

        /// Reports success only once the page shows something, so no problem,
        /// whatever its cause, can leave the app on a blank screen.
        func waitForContent(in webView: WKWebView) {
            contentCheck = Task { @MainActor [weak self, weak webView] in
                for _ in 0..<40 {
                    try? await Task.sleep(for: .milliseconds(500))
                    guard !Task.isCancelled, let self, let webView else { return }
                    let text = try? await webView.evaluateJavaScript("document.body ? document.body.innerText.trim() : ''") as? String
                    if let text, !text.isEmpty {
                        log.notice("Showing \(webView.url?.path() ?? "", privacy: .public)")
                        return self.parent.onReady()
                    }
                }
                guard !Task.isCancelled else { return }
                log.error("Page stayed empty")
                self?.parent.onFailure("The page stayed empty for 20 seconds.")
            }
        }

        @objc func reload(_ sender: UIRefreshControl) {
            webView?.reload()
        }

        // Only pages from the Mac open in the app. Other links go to Safari.
        func webView(
            _ webView: WKWebView,
            decidePolicyFor action: WKNavigationAction,
            decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
        ) {
            guard let target = action.request.url,
                  target.scheme == "http" || target.scheme == "https",
                  // WebKit lowercases host names, and the Mac's name has capitals.
                  target.host()?.lowercased() != parent.url.host()?.lowercased()
                      || target.port != parent.url.port
            else { return decisionHandler(.allow) }
            if action.navigationType == .linkActivated { UIApplication.shared.open(target) }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            fail(webView, error)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            fail(webView, error)
        }

        // iOS can end the page's process while the app is in the background.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }

        private func fail(_ webView: WKWebView, _ error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            let error = error as NSError
            // A cancelled load means another one replaced it.
            guard error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
            contentCheck?.cancel()
            log.error("Load failed: \(error.code, privacy: .public)")
            parent.onFailure("\(error.localizedDescription) (\(error.code))")
        }
    }
}
