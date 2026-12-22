# Campaign Center (UA Center)

Web app cho team UA: trang **Campaign Center** có giao diện và cách dùng giống hệt Campaign Center của Cost Center (`dash.costcenter.net`), chạy trên số Databuckets đã tính sẵn (bộ UA Center, insight "ROAS by campaign · cohort (L2)" của từng game). Hiện có tab Campaign Intel, đọc file CSV xuất từ Databuckets (Phase 1) hoặc số live qua MCP của Databuckets bằng token MCP của từng người xem (Phase 2). Các trang khác làm sau.

Đọc trước khi làm:
- `docs/SPEC.md`: phạm vi, màn hình, tương tác, thứ tự build, tiêu chí nghiệm thu.
- `docs/DATA.md`: cột dữ liệu, công thức từng chỉ số, độ chín cohort, store fee.
- `reference/COSTCENTER-UI.md`: số đo giao diện Cost Center (màu, cỡ, font, cách tô ô, định dạng số, danh sách cột).
- `reference/screenshots/`: ảnh chụp Cost Center. Đây là đích cần giống.
- `reference/insight-81523-formulas.txt`: công thức Databuckets đang dùng ở bước cuối insight.
- `docs/OPEN-QUESTIONS.md`: điều chưa chốt và mặc định đang làm.
- `docs/PLAN.md`: kế hoạch build Phase 1 đã duyệt (file, test, rủi ro từng bước).

Không sửa thư mục `reference/`.

## Stack
Next.js (App Router) + TypeScript strict, Ant Design 5, AG Grid Enterprise (theme Quartz), ECharts, papaparse, dayjs, Vitest, Playwright. Không thêm thư viện UI khác.

## Kiến trúc
- `src/lib/data/`: `DataSource` + `CsvSnapshotSource` (Phase 1). Phase 2: `DatabucketsSource` (`databuckets/`) chạy insight qua MCP sau API route `/api/report` phía server, bằng token MCP của người đang xem (nhập một lần ở `/token`, lưu trong cookie HttpOnly đã mã hoá). Token không bao giờ ra trình duyệt ở dạng đọc được, không ghi log.
- `src/server/auth/`, `src/server/http/`, `src/proxy.ts`: đăng nhập (mật khẩu hoặc Google Workspace), phiên trong cookie HttpOnly, quyền theo game (`AUTH_GAMES`), giới hạn tần suất. Mang từ ABI Hub sang. Mọi trang, API và file `/data/*.csv` đều qua `proxy.ts`; API route kiểm phiên lần nữa. Chạy local hoặc test không cần đăng nhập thì đặt `AUTH_DISABLED=1`.
- `src/lib/metrics/`: registry chỉ số + gộp nhóm + độ chín cohort + store fee + trạng thái campaign. Hàm thuần, không phụ thuộc React, có unit test.
- `src/config/`: `metrics.ts` (registry), `templates.ts` (mẫu cột "Super"), `networks.ts` (tên, màu network), `games.ts`.
- `src/components/report-grid/`: mọi thứ liên quan AG Grid (cột, ô, tô màu, header, side bar, export). Phần khác của app không import thẳng AG Grid.
- `src/components/layout/`: sider, header, footer.
- `src/app/apps/[game]/campaign-center/`: trang chính.

## Quy ước (không được đổi)
- Số trên app = cộng cột thô của dòng lá rồi mới chia. Không bao giờ trung bình tỉ lệ.
- Mốc Dn chỉ dùng cohort đủ tuổi (`cohort_age ≥ n`), không có thì để trống.
- Không bịa số, không thêm chỉ số chưa có công thức trong `docs/DATA.md`. Thiếu gì ghi vào `docs/OPEN-QUESTIONS.md`.
- Tên cột, tiền tố, thứ tự cột theo Cost Center (`reference/COSTCENTER-UI.md`). Cột chưa có dữ liệu thì `available: false`, không hiện.
- Không chép logo, tên thương hiệu, icon, ảnh hay file nào của Cost Center. Tên app: "UA Center".
- Chữ trên giao diện: tiếng Anh như Cost Center (team UA quen); tooltip giải thích có thể tiếng Việt.
- Ngày theo UTC, tiền USD.

## Lệnh
- `npm run dev` → http://localhost:3000
- `npm test` (Vitest), `npm run e2e` (Playwright), `npm run test:perf` (hai test đo thời gian, chạy khi máy rảnh)
- `npm run auth:hash -- ten@example.com`: tạo một mục `email=chuỗi-băm` cho `AUTH_USERS`
- `npm run build && npm run lint && npx tsc --noEmit` phải sạch trước khi báo xong một bước.

## Cách làm việc
- Làm theo từng bước trong `docs/SPEC.md` mục "Thứ tự build". Xong bước nào thì chạy test, build, rồi commit.
- Bước giao diện nào cũng chụp màn hình (Playwright, viewport 1920×1080) và đặt cạnh ảnh tham chiếu tương ứng trước khi báo xong.
- Số trên bảng phải qua được mục "Kiểm số" trong SPEC. Lệch thì sửa trước khi làm tiếp.
