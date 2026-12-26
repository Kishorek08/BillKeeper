import ExpoModulesCore
import PDFKit
import UIKit

public class PdfPageRendererModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfPageRenderer")

    AsyncFunction("renderPagesAsync") { (pdfUri: String, maxPages: Int, targetWidth: Int) -> [String] in
      let url = URL(string: pdfUri) ?? URL(fileURLWithPath: pdfUri)
      guard let document = PDFDocument(url: url) else {
        throw NSError(domain: "PdfPageRenderer", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unable to open PDF document"])
      }

      let total = document.pageCount
      let count = min(total, max(1, maxPages))
      let widthCap = CGFloat(min(max(targetWidth, 900), 2400))
      let stamp = Int(Date().timeIntervalSince1970 * 1000)
      var results: [String] = []

      for i in 0..<count {
        guard let page = document.page(at: i) else { continue }
        let bounds = page.bounds(for: .mediaBox)
        let scale = widthCap / max(1, bounds.width)
        let targetSize = CGSize(width: bounds.width * scale, height: bounds.height * scale)

        let renderer = UIGraphicsImageRenderer(size: targetSize)
        let image = renderer.image { ctx in
          UIColor.white.set()
          ctx.fill(CGRect(origin: .zero, size: targetSize))
          ctx.cgContext.translateBy(x: 0, y: targetSize.height)
          ctx.cgContext.scaleBy(x: scale, y: -scale)
          page.draw(with: .mediaBox, to: ctx.cgContext)
        }

        if let data = image.jpegData(compressionQuality: 0.92) {
          let outUrl = FileManager.default.temporaryDirectory
            .appendingPathComponent("bk_rendered_\(stamp)_p\(i).jpg")
          try data.write(to: outUrl)
          results.append(outUrl.absoluteString)
        }
      }
      return results
    }
  }
}
