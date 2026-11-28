// 用 macOS 自带的 Vision 框架做商品主体分割。
// 用法: swift scripts/segment.swift <输入图片> <输出目录>
// 输出（每个主体一份）:
//   <输出目录>/cutout-<序号>.png   带透明通道的抠图（背景为透明）
// 仅能在 macOS 14+ 上运行。
import CoreImage
import Foundation
import Vision

let arguments = CommandLine.arguments
guard arguments.count >= 3 else {
  FileHandle.standardError.write("usage: segment <input> <outputDir>\n".data(using: .utf8)!)
  exit(1)
}

let inputURL = URL(fileURLWithPath: arguments[1])
let outputURL = URL(fileURLWithPath: arguments[2])
try FileManager.default.createDirectory(at: outputURL, withIntermediateDirectories: true)

guard let source = CGImageSourceCreateWithURL(inputURL as CFURL, nil),
  let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
else {
  FileHandle.standardError.write("cannot read image\n".data(using: .utf8)!)
  exit(2)
}

let handler = VNImageRequestHandler(cgImage: image, options: [:])
let request = VNGenerateForegroundInstanceMaskRequest()
do {
  try handler.perform([request])
} catch {
  FileHandle.standardError.write("vision failed: \(error)\n".data(using: .utf8)!)
  exit(3)
}

guard let observations = request.results, !observations.isEmpty,
  let first = observations.first
else {
  FileHandle.standardError.write("no subject found\n".data(using: .utf8)!)
  exit(4)
}

let context = CIContext()
let colorSpace = CGColorSpaceCreateDeviceRGB()
let instanceCount = first.allInstances.max() ?? 0

func write(_ image: CIImage, _ name: String) -> Bool {
  do {
    try context.writePNGRepresentation(
      of: image, to: outputURL.appendingPathComponent(name), format: .RGBA8, colorSpace: colorSpace)
    return true
  } catch {
    FileHandle.standardError.write("write \(name) failed: \(error)\n".data(using: .utf8)!)
    return false
  }
}

// 实例编号从 1 开始，0 表示背景。
var written = 0
for index in 1...max(instanceCount, 1) {
  let instances = IndexSet(integer: index)

  if let cutoutBuffer = try? first.generateMaskedImage(
    ofInstances: instances, from: handler, croppedToInstancesExtent: false),
    write(CIImage(cvPixelBuffer: cutoutBuffer), "cutout-\(index).png")
  {
    written += 1
  }
}

print("instances written: \(written)")
