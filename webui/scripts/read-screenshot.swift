import Foundation
import Vision

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

struct Cell {
    let box: CGRect
    let value: String
}

func csvField(_ input: String) -> String {
    var value = input.precomposedStringWithCompatibilityMapping
        .trimmingCharacters(in: .whitespacesAndNewlines)
    if value.range(of: #"^[¥$]?[-+]?\d[\d, ]*(\.\d+)?%?$"#, options: .regularExpression) != nil {
        value.removeAll { "¥$, ".contains($0) }
    }
    if value.contains(",") || value.contains("\"") || value.contains("\n") {
        return "\"" + value.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }
    return value
}

let data = FileHandle.standardInput.readDataToEndOfFile()
guard !data.isEmpty else { fail("截图为空，请重新上传。") }
let plainText = CommandLine.arguments.dropFirst().first == "text"
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "en-US"]
request.usesLanguageCorrection = false
do {
    try VNImageRequestHandler(data: data, options: [:]).perform([request])
} catch {
    fail("无法读取截图，请上传清晰的 PNG 或 JPEG 图片。")
}

let cells = (request.results ?? []).compactMap { observation -> Cell? in
    guard let text = observation.topCandidates(1).first?.string else { return nil }
    return Cell(box: observation.boundingBox, value: plainText ? text : csvField(text))
}.sorted { $0.box.midY > $1.box.midY }

// Vision uses a bottom-left origin. Group cells by their vertical centers.
var rows = [[Cell]]()
for cell in cells {
    if let first = rows.last?.first,
       first.box.midY - cell.box.midY < max(first.box.height, cell.box.height) * 0.6 {
        rows[rows.count - 1].append(cell)
    } else {
        rows.append([cell])
    }
}
if plainText {
    guard !rows.isEmpty else { fail("未识别到文字，请上传清晰的截图。") }
    for row in rows {
        print(row.sorted { $0.box.minX < $1.box.minX }.map(\.value).joined(separator: " "))
    }
    exit(0)
}
guard let start = rows.firstIndex(where: { $0.count >= 2 }) else {
    fail("未识别出表格，请保留表头和数据行，并确保各列间距清晰。")
}
let headers = rows[start].sorted { $0.box.midX < $1.box.midX }
var lines = [headers.map(\.value).joined(separator: ",")]
for row in rows.dropFirst(start + 1) {
    var fields = Array(repeating: "", count: headers.count)
    for cell in row.sorted(by: { $0.box.midX < $1.box.midX }) {
        // Preserve blanks when a value is absent or unreadable.
        let column = headers.indices.min {
            abs(headers[$0].box.midX - cell.box.midX) < abs(headers[$1].box.midX - cell.box.midX)
        }!
        guard fields[column].isEmpty else {
            fail("部分单元格无法分列，请裁剪至表格区域后重试。")
        }
        fields[column] = cell.value
    }
    lines.append(fields.joined(separator: ","))
}
guard lines.count > 1 else { fail("未识别出数据行，请上传包含表头和数据的完整截图。") }
print(lines.joined(separator: "\n"))
