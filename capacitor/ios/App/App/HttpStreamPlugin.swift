import Foundation
import Capacitor

/// HTTP client that streams the response body to the web layer while it arrives.
/// Used for AI servers in the local network (Ollama, LM Studio, ...), which the
/// WebView's fetch() can't reach: they reject the capacitor:// origin (CORS).
/// CapacitorHttp buffers the whole response, so it can't show live chat answers
/// or download progress.
///
/// request() keeps its callback alive and emits {type:'response'}, any number of
/// {type:'data'} (base64) and a final {type:'end'}, or rejects.
@objc(HttpStreamPlugin)
public class HttpStreamPlugin: CAPPlugin, CAPBridgedPlugin, URLSessionDataDelegate {
    public let identifier = "HttpStreamPlugin"
    public let jsName = "HttpStream"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnCallback),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private struct Entry {
        let id: String
        let call: CAPPluginCall
        let task: URLSessionDataTask
    }

    // Serial queue: runs the delegate callbacks and guards `entries`.
    private let queue: OperationQueue = {
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        return queue
    }()
    private var entries: [Int: Entry] = [:]
    private lazy var session = URLSession(
        configuration: .ephemeral, delegate: self, delegateQueue: queue)

    @objc func request(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let url = URL(string: call.getString("url") ?? ""),
              ["http", "https"].contains(url.scheme?.lowercased() ?? "") else {
            call.reject("id and an http(s) url are required")
            return
        }
        var request = URLRequest(url: url)
        request.httpMethod = call.getString("method") ?? "GET"
        // Idle timeout: it restarts whenever data arrives.
        request.timeoutInterval = (call.getDouble("timeout") ?? 60000) / 1000
        request.cachePolicy = .reloadIgnoringLocalCacheData
        for (name, value) in call.getObject("headers") ?? [:] {
            request.setValue(value as? String, forHTTPHeaderField: name)
        }
        request.httpBody = call.getString("body")?.data(using: .utf8)

        call.keepAlive = true
        queue.addOperation {
            let task = self.session.dataTask(with: request)
            self.entries[task.taskIdentifier] = Entry(id: id, call: call, task: task)
            task.resume()
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        let id = call.getString("id")
        queue.addOperation {
            // Ends in didCompleteWithError, which releases the call.
            self.entries.values.first { $0.id == id }?.task.cancel()
        }
        call.resolve()
    }

    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask,
                           didReceive response: URLResponse,
                           completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let http = response as? HTTPURLResponse
        var headers: [String: String] = [:]
        for (name, value) in http?.allHeaderFields ?? [:] {
            headers["\(name)"] = "\(value)"
        }
        entries[dataTask.taskIdentifier]?.call.resolve([
            "type": "response",
            "status": http?.statusCode ?? 0,
            "headers": headers
        ])
        completionHandler(.allow)
    }

    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        entries[dataTask.taskIdentifier]?.call.resolve([
            "type": "data",
            "data": data.base64EncodedString()
        ])
    }

    public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let entry = entries.removeValue(forKey: task.taskIdentifier) else {
            return
        }
        // last event: lets the web layer drop its callback
        entry.call.keepAlive = false
        if let error = error {
            // a cancelled request ends here too; the web layer already moved on
            entry.call.reject(error.localizedDescription)
        } else {
            entry.call.resolve(["type": "end"])
        }
        bridge?.releaseCall(entry.call)
    }
}
