"""Read the main body of a DOCX or the text layer of a PDF from stdin."""

import io
import os
import resource
import sys
import zipfile
from xml.etree import ElementTree

MIB = 1024 * 1024


def read_docx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if len(archive.infolist()) > 2000:
            sys.exit("文档内容过多，请拆分后上传。")
        with archive.open("word/document.xml") as source:
            xml = source.read(8 * MIB + 1)
    if len(xml) > 8 * MIB:
        sys.exit("文档正文过大，请拆分后上传。")
    if b"<!DOCTYPE" in xml.replace(b"\0", b""):
        sys.exit("无法读取含 DTD 的文档。")

    # Walk in document order, including paragraphs inside tables.
    parts = []
    separators = {"tab": "\t", "br": "\n", "cr": "\n", "p": "\n"}
    for _, element in ElementTree.iterparse(io.BytesIO(xml)):
        tag = element.tag.split("}")[-1]
        if tag == "t" and element.text:
            parts.append(element.text)
        elif tag in separators:
            parts.append(separators[tag])
        element.clear()
    return "".join(parts).strip()


def main():
    resource.setrlimit(resource.RLIMIT_CPU, (15, 16))
    if sys.argv[1] == "pdf":
        # Keep the route's process timeout and stdout limit on the PDF reader.
        try:
            os.execlp("pdftotext", "pdftotext", "-enc", "UTF-8", "-nopgbrk", "-", "-")
        except FileNotFoundError:
            sys.exit("本机缺少 pdftotext，请直接粘贴 PDF 正文。")
    try:
        text = read_docx(sys.stdin.buffer.read())
    except (zipfile.BadZipFile, KeyError, ElementTree.ParseError, RuntimeError, ValueError):
        sys.exit("无法读取文档，请上传未加密的 DOCX 文件。")
    if not text:
        sys.exit("文档没有可提取的正文，请上传截图。")
    print(text)


if __name__ == "__main__":
    main()
