import SwiftUI
import WebKit

struct WebView: UIViewRepresentable {
    let url: URL
    @Binding var pageColor: Color
    let onFailure: () -> Void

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
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let parent: WebView
        private weak var webView: WKWebView?
        private var colorObservation: NSKeyValueObservation?

        init(_ parent: WebView) { self.parent = parent }

        /// Matches the strips around the notch and home bar to the page.
        func watchColor(of webView: WKWebView) {
            self.webView = webView
            colorObservation = webView.observe(\.underPageBackgroundColor) { [weak self] webView, _ in
                guard let color = webView.underPageBackgroundColor else { return }
                DispatchQueue.main.async { self?.parent.pageColor = Color(uiColor: color) }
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
                  target.host() != parent.url.host() || target.port != parent.url.port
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
            if error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled { parent.onFailure() }
        }
    }
}
