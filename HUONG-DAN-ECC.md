# Build Campaign Center bằng Claude Code + ECC

Cách ECC hoạt động và các lệnh chung: xem `../abi-hub/HUONG-DAN-ECC.md` (giống hệt). Tóm tắt lệnh hay dùng: `/ecc:plan`, `/code-review`, `/build-fix`, `/test-coverage`, `/security-scan`, `/context-budget`, `/save-session`, `/resume-session`.

## Bước 0 · Chuẩn bị dữ liệu (làm trên Databuckets, một lần)
1. Chờ Slice Master chạy bù xong (dự kiến tối 18/12).
2. Mở https://app.databuckets.com/insight/81523, đặt `Install Range` = 20261129 → 20261217, `Store fee %` = 0, các ô Network / Campaign / Country để trống. Run.
3. Tải CSV bảng kết quả, lưu thành `data/slicemaster_20261129_20261217.csv` trong thư mục này.
4. Muốn thêm game: làm tương tự với insight của game đó (Swarm 80803; Last Combat 81503 chỉ sau khi sửa lỗi cost) rồi thêm một dòng vào `data/games.json`.

## Chuẩn bị Claude Code (một lần)
```
cd ~/Documents/Claude/campaign-center
git init
claude
```

## Các bước build
Dán từng prompt vào Claude Code. Xong bước nào, xem kết quả, rồi mới sang bước sau.

### Bước 1 · Lập kế hoạch
```
/ecc:plan "Đọc CLAUDE.md, docs/SPEC.md, docs/DATA.md, reference/COSTCENTER-UI.md, docs/OPEN-QUESTIONS.md và xem hết ảnh trong reference/screenshots. Lập kế hoạch build Phase 1 theo đúng mục 'Thứ tự build' trong SPEC. Liệt kê file sẽ tạo, test sẽ viết, rủi ro (nhất là AG Grid Enterprise và luật độ chín cohort). Chưa viết code."
```
Đọc kế hoạch, sửa bằng lời nếu chưa đúng ý. Đồng ý thì gõ: `OK, làm bước 1 của kế hoạch`.

### Bước 2 · Khởi tạo dự án
```
Làm bước 1 trong SPEC: khởi tạo Next.js + TypeScript strict + Ant Design 5 + AG Grid Enterprise + ECharts + Vitest + Playwright + ESLint, font IBM Plex Sans, nạp CSV trong data/ qua data/games.json. Chạy build và lint cho sạch rồi commit.
```

### Bước 3 · Data layer và chỉ số (test trước)
```
Dùng skill tdd-workflow. Làm bước 2 và 3 trong SPEC: viết test trước theo mục 'Kiểm số' (golden test mức lá so với cột tỉ lệ Databuckets xuất kèm trong CSV, gộp nhóm, độ chín cohort, store fee), rồi viết CsvSnapshotSource và registry chỉ số trong src/lib/metrics. Chỉ dừng khi mọi test khớp.
```

### Bước 4 · Khung app
```
Làm bước 4 trong SPEC: sider, header, footer, trang All Apps, sáng / tối. Màu và cỡ lấy đúng reference/COSTCENTER-UI.md. Chụp màn hình 1920x1080 và đặt cạnh reference/screenshots/00-app-overview-sidebar.jpg.
```
Mở Terminal khác chạy `npm run dev`, xem http://localhost:3000.

### Bước 5 · Form và thanh công cụ
```
Làm bước 5 trong SPEC: Template, Date Range, Store fee %, Filters dimension và metric, Run Report, segmented Campaign và View, đồng bộ URL. So với ảnh 01 và 02.
```

### Bước 6 · Bảng
```
Làm bước 6 trong SPEC: bảng AG Grid đủ mọi mục ở phần 'Bảng' (nhóm nhiều cấp, đổi Row Groups, ô theo cấp, data bar và heatmap, định dạng số, header 2 dòng, menu cột, lọc cột, side bar Columns và Filters, Total, phân trang). So với ảnh 02, 04, 05, 06, 07, 11, 12, 19.
```

### Bước 7 · Mini chart, Full screen, Export
```
Làm bước 7 trong SPEC: mini chart popover, Full screen, Export CSV, Refresh, AI drawer giả. So với ảnh 09, 10, 13, 15.
```

### Bước 8 · Kiểm tra
```
Làm bước 8 trong SPEC bằng skill e2e-testing: smoke test, chụp các màn hình chính ở 1920x1080 và đặt cạnh ảnh tham chiếu.
```
Sau đó lần lượt gõ `/code-review`, `/test-coverage`, `/security-scan`. Build lỗi lúc nào thì `/build-fix`.

### Bước 9 · Kiểm số bằng mắt
Mở Databuckets insight 81523 (cùng khoảng ngày) và app cạnh nhau, chọn vài campaign: Cost, Attributed Installs, LTV D0, ROAS D0, RR D1 phải ra cùng số (dòng nhóm có thể khác ở mốc D3, D7 do luật độ chín, đó là chủ ý).

## Mẹo
- Mỗi lần chỉ giao một bước.
- Lệnh lạ khi Claude Code xin quyền: hỏi lại "lệnh này làm gì".
- Context đầy: `/save-session`, `/clear`, `/resume-session`.
- AG Grid Enterprise in watermark và báo lỗi license trong console khi chưa có key: bình thường lúc phát triển.

## Phase 2 (sau)
Nối Databuckets live (`DatabucketsSource`), Ad Group Intel, Activity Logs, AI Chat, cảnh báo, các trang Creative Center / Site ID Center / Release Intel dùng lại `report-grid`.
