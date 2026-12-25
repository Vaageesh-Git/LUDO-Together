import SwiftUI
import WebKit

@main
struct LudoTogetherApp: App {
    @State private var failed = false
    @State private var attempt = 0
    var body: some Scene {
        WindowGroup {
            ZStack {
                GameWebView(failed: $failed).id(attempt)
                    .ignoresSafeArea(edges: .bottom)
                if failed {
                    Color(red: 0.97, green: 0.96, blue: 0.92).ignoresSafeArea()
                    VStack(spacing: 20) {
                        Text("Ludo Together").font(.largeTitle.bold())
                        Text("Check your internet connection and try again.")
                        Button("Try again") { failed = false; attempt += 1 }
                            .buttonStyle(.borderedProminent)
                        Text("Made by Vaageesh").font(.footnote)
                    }.padding()
                }
            }
        }
    }
}

struct GameWebView: UIViewRepresentable {
    @Binding var failed: Bool
    private var server: URL {
        let value = Bundle.main.object(forInfoDictionaryKey: "LudoServerURL") as? String
        return URL(string: value ?? "http://localhost:3000")!
    }
    func makeCoordinator() -> Coordinator { Coordinator(server: server, failed: $failed) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "share")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.scrollView.contentInsetAdjustmentBehavior = .automatic
        context.coordinator.web = web
        web.load(URLRequest(url: server))
        return web
    }
    func updateUIView(_ webView: WKWebView, context: Context) {}
    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        let server: URL
        var failed: Binding<Bool>
        weak var web: WKWebView?
        init(server: URL, failed: Binding<Bool>) { self.server = server; self.failed = failed }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { failed.wrappedValue = true }
        }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { failed.wrappedValue = true }
        }
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = navigationAction.request.url
            let same = url?.scheme == server.scheme && url?.host == server.host && url?.port == server.port
            decisionHandler(same ? .allow : .cancel)
        }
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let value = message.body as? String,
                  let url = URL(string: value), url.host == server.host,
                  let web = web, let controller = web.window?.rootViewController else { return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = web
            sheet.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.midY, width: 1, height: 1)
            controller.present(sheet, animated: true)
        }
    }
}
