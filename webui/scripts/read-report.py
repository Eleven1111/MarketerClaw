"""Convert a report on stdin to UTF-8 CSV using only the first worksheet."""

import csv
import io
import resource
import sys
import warnings
import zipfile
from datetime import datetime, time

MIB = 1024 * 1024
MAX_UNCOMPRESSED = 32 * MIB
CHUNK_SIZE = 65536


def fail(message):
    sys.exit(message)


def excel_rows(data):
    try:
        from openpyxl import load_workbook
    except ImportError:
        fail("读取 Excel 需要 openpyxl，请另存为 CSV 后上传。")

    source = io.BytesIO(data)
    with zipfile.ZipFile(source) as archive:
        files = archive.infolist()
        if len(files) > 2000:
            fail("Excel 解压后过大，请精简工作簿或另存为 CSV。")
        total = 0
        for entry in files:
            check_xml = entry.filename.lower().endswith((".xml", ".rels"))
            carry = b""
            with archive.open(entry, "r") as stream:
                while True:
                    chunk = stream.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_UNCOMPRESSED:
                        fail("Excel 解压后过大，请精简工作簿或另存为 CSV。")
                    if check_xml:
                        probe = carry + chunk.replace(b"\0", b"")
                        if b"<!DOCTYPE" in probe:
                            fail("不支持含 DTD 的 Excel 文件。")
                        carry = probe[-16:]

    source.seek(0)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        book = load_workbook(source, read_only=True, data_only=True, keep_links=False)
    try:
        if not book.worksheets:
            fail("Excel 中没有工作表。")
        sheet = book.worksheets[0]
        # Avoid padding sparse rows to the workbook's declared dimensions.
        sheet.reset_dimensions()
        for row in sheet.iter_rows(values_only=True):
            yield [v.date().isoformat() if isinstance(v, datetime) and v.time() == time()
                   else v for v in row]
    finally:
        book.close()


def text_rows(data, extension):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = data.decode("gb18030")
        except UnicodeDecodeError:
            fail("报表编码无法识别，请使用 UTF-8 或 GB18030。")
    if "\0" in text:
        fail("请上传 UTF-8 或 GB18030 编码的文本报表。")
    header = text.partition("\n")[0]
    tab = extension == "tsv" or ("\t" in header and "," not in header)
    return csv.reader(io.StringIO(text, newline=""), delimiter="\t" if tab else ",", strict=True)


def main():
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (15, 15))
    except (AttributeError, OSError, ValueError):
        pass
    if len(sys.argv) != 2 or sys.argv[1].lower() not in ("csv", "tsv", "xlsx"):
        fail("仅支持 CSV、TSV 和 XLSX 文件。")
    extension = sys.argv[1].lower()
    data = sys.stdin.buffer.read(5 * MIB + 1)
    if len(data) > 5 * MIB:
        fail("报表大小不能超过 5 MiB。")
    rows = excel_rows(data) if extension == "xlsx" else text_rows(data, extension)
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    count = 0
    for index, row in enumerate(rows):
        if index > 50000 or len(row) > 256:
            fail("报表最多支持 50000 行数据和 256 列。")
        if not any(v is not None and str(v).strip() for v in row):
            continue
        writer.writerow(row)
        count += 1
        if output.tell() > 8 * MIB:
            fail("转换后的报表超过 8 MiB，请拆分上传。")
    if count < 2:
        fail("报表需要表头和至少一行数据。")
    result = output.getvalue().encode("utf-8")
    if len(result) > 8 * MIB:
        fail("转换后的报表超过 8 MiB，请拆分上传。")
    sys.stdout.buffer.write(result)


if __name__ == "__main__":
    try:
        main()
    except csv.Error:
        fail("分隔符、引号或字段长度异常，请检查报表格式。")
    except Exception:
        fail("无法读取报表，请检查文件格式、加密状态和内容是否完整。")
