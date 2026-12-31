# web2pdf: PDF A5 dựng từ chính bản web của sổ tay

Chạy cho cả 13 sổ (dựng rồi kiểm, khoảng 1 phút):

    bash chay.sh            # bỏ qua sổ có PDF mới hơn index.html; bị ngắt thì chạy lại lệnh này
    bash chay.sh --lai      # dựng lại hết
    bash chay.sh --lai suy-tim pacing      # chỉ vài sổ
    WORK=/đường/dẫn/kho bash chay.sh       # kho nằm chỗ khác (mặc định ../work)

Một sổ: `node web2pdf.js <index.html> <ra.pdf> [--url=https://…/] [--ngay=31/12/2026] [--giu]` (`--giu`: giữ lại DOM bản in để xem lỗi).

- `ra/<kho>.pdf`: bản in. `ra/<kho>.json`: số trang từng bài, nhật ký chỗ đã đổi. `ra/<kho>.kiem.json`: kết quả kiểm, câu nào web có mà PDF không.
- `web2pdf.js` mở index.html bằng Chromium (không ra mạng), xếp lại bài theo mục lục web, in, đọc số trang thật từ PDF, điền vào mục lục và mọi "trang N", in lại tới khi ổn định, thêm dấu trang. Không ghi gì vào kho.
- `kiem.py` đọc thẳng index.html và PDF, độc lập với web2pdf. `font/`: Inter đổi sang TrueType (`otf2ttf.py`) để chữ nhúng gọn, tìm và chép được.
- Đổi ngày bản web: thêm `--ngay=` vào dòng gọi node trong `chay.sh`.
- Cần: node + playwright + pdf-lib (mặc định tìm ở /opt/npm-tools/node_modules, đổi bằng biến NPM_TOOLS), python3 + pymupdf + lxml.
