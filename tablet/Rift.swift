import SwiftUI
import WebKit
import AVFAudio

@main
struct RiftApp: App {
    var body: some Scene {
        WindowGroup {
            Instrument()
                .preferredColorScheme(.dark)
                .background(Color(red: 0.05, green: 0.06, blue: 0.08).ignoresSafeArea())
        }
    }
}

struct Instrument: UIViewControllerRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }

    func makeUIViewController(context: Context) -> UIViewController {
        let host = UIViewController()
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "shareFile")
        let view = WKWebView(frame: .zero, configuration: config)
        context.coordinator.presenter = host
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.isOpaque = false
        view.scrollView.bounces = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.isMultipleTouchEnabled = true
        host.view = view
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        context.coordinator.load(view)
        return host
    }

    func updateUIViewController(_ controller: UIViewController, context: Context) {}

    @MainActor
    final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
        weak var presenter: UIViewController?
        // A stable, private origin for IndexedDB and AudioWorklet. WebKit receives
        // the entire response from the app bundle. No connection is made.
        private let origin = URL(string: "https://rift.invalid/")!

        func load(_ view: WKWebView) {
            guard let file = Bundle.main.url(forResource: "index", withExtension: "html"),
                  let html = try? String(contentsOf: file, encoding: .utf8) else {
                view.loadHTMLString("Rift's resources are missing. Rebuild the iPad package.", baseURL: origin)
                return
            }
            view.loadSimulatedRequest(URLRequest(url: origin), responseHTML: html)
        }

        // Reload after an isolated crash. Stop at the third within a minute, so
        // a project that always crashes cannot reload forever.
        private var crashes: [TimeInterval] = []

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            let now = ProcessInfo.processInfo.systemUptime
            crashes = crashes.filter { now - $0 < 60 } + [now]
            if crashes.count < 3 { load(webView) } else { offerReload(webView) }
        }

        // A native button still works with no web process, and unlike an alert
        // it can't be blocked by a share sheet that is already open.
        private func offerReload(_ view: WKWebView) {
            var style = UIButton.Configuration.filled()
            style.title = "Reload Rift"
            style.subtitle = "Rift stopped three times within a minute"
            style.titleAlignment = .center
            style.buttonSize = .large
            let retry = UIAction { [weak self, weak view] action in
                (action.sender as? UIView)?.removeFromSuperview()
                guard let self, let view else { return }
                self.crashes = []
                self.load(view)
            }
            let button = UIButton(configuration: style, primaryAction: retry)
            button.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(button)
            NSLayoutConstraint.activate([
                button.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                button.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            ])
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.request.url == origin ? .allow : .cancel)
        }

        func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            let local = frame.isMainFrame && origin.protocol == "https" && origin.host == self.origin.host
            decisionHandler(local ? .prompt : .deny)
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard let host = presenter, host.presentedViewController == nil, message.frameInfo.isMainFrame,
                  message.frameInfo.securityOrigin.host == origin.host,
                  let body = message.body as? [String: String], let encoded = body["data"],
                  let data = Data(base64Encoded: encoded), let name = body["name"],
                  (name.hasSuffix(".wav") && data.starts(with: "RIFF".utf8)) ||
                  (name.hasSuffix(".rift") && data.starts(with: "RIFT".utf8)) ||
                  (name.hasSuffix(".mid") && data.starts(with: "MThd".utf8)) ||
                  (name.hasSuffix(".zip") && data.starts(with: [0x50, 0x4b, 0x03, 0x04])) else {
                replyHandler(nil, "Invalid export")
                return
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let file = folder.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try data.write(to: file)
                let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                share.popoverPresentationController?.sourceView = host.view
                share.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX,
                    y: host.view.bounds.midY, width: 1, height: 1)
                share.completionWithItemsHandler = { _, completed, _, error in
                    try? FileManager.default.removeItem(at: folder)
                    replyHandler(completed, error?.localizedDescription)
                }
                host.present(share, animated: true)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }
}
