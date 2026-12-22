# Campaign Center · Spec Phase 1

## Mục tiêu
Dựng trang **Campaign Center** (tab Campaign Intel) có giao diện và cách dùng **giống hệt** trang Campaign Center của Cost Center (`dash.costcenter.net/.../roas-by-campaign`), chạy trên số Databuckets đã tính sẵn (xem `DATA.md`). Người dùng: team UA của studio (Super Game), xem hằng ngày, đi sâu network → campaign → country → ngày.

"Giống hệt" nghĩa là: cùng bố cục, cùng thứ tự và tên cột, cùng cách tô màu, cùng tương tác bảng, cùng định dạng số. Không chép logo, tên thương hiệu, icon hay file nào của Cost Center: dùng tên **UA Center** và logo riêng (chữ + icon đơn giản tự vẽ).

Nguồn sự thật về giao diện: `reference/COSTCENTER-UI.md` (số đo) và `reference/screenshots/` (ảnh). Khi spec và ảnh lệch nhau, theo ảnh và ghi lại vào `docs/OPEN-QUESTIONS.md`.

## Stack
- Next.js (App Router) + TypeScript strict.
- **Ant Design 5** (token mặc định, `@ant-design/nextjs-registry`), icon `@ant-design/icons`. Không dùng Tailwind cho component antd; CSS module hoặc `antd-style` cho phần tự viết.
- **AG Grid** (`ag-grid-react`, theme Quartz, API theming mới), bản **Enterprise** vì cần row grouping, side bar Columns / Filters, menu cột. Chạy chế độ dùng thử (có watermark) khi phát triển; cần license trước khi đưa cho khách dùng thật (xem OPEN-QUESTIONS). Toàn bộ code bảng gói trong `src/components/report-grid/` để sau này thay được.
- Biểu đồ mini: ECharts (`echarts-for-react`), một line chart nhỏ.
- CSV: `papaparse`. Ngày: `dayjs` (antd đã dùng).
- Test: Vitest (logic), Playwright (giao diện, so ảnh chụp).

## Màn hình

### Khung app (giống ảnh `00`, `02`)
- **Sider** tối `#001529`, rộng 210px, thu gọn được bằng nút ☰ ở header:
  - Logo UA Center + tên org ("Super Game").
  - "← All Apps" (về trang chọn game).
  - Khối game: icon game, tên game 2 dòng, badge platform (Android), icon link (mở store).
  - Menu: Overview, Custom Dashboard, **Campaign Center**, Creative Center, Site ID Center, Custom Report, Cohort, Release Intel, Prediction, Settings. Phase 1 chỉ Campaign Center chạy; mục khác mở trang trống "Sắp có".
  - Cuối sider: Help, "UA Center 2026".
- **Header** trắng 64px: nút ☰, bên phải nút sáng / tối, chuông (chưa có chức năng), avatar + tên.
- **Footer**: dòng chữ nhỏ xám giữa trang.
- Trang **All Apps** `/`: lưới thẻ game (icon, tên, publisher, Avg. Daily Cost, Avg. Daily Rev từ dữ liệu đang có). Bấm thẻ vào Campaign Center của game.

### Trang Campaign Center `/apps/[game]/campaign-center`
Tabs kiểu card: **Campaign Intel** | Ad Group Intel | Activity Logs. Hai tab sau Phase 1 hiện form rỗng / Empty "Sắp có". URL `?tab=adgroup-intel` như Cost Center.

#### Form (ảnh `01`)
Card trắng, nhãn đậm bên trái, control bên phải:
1. **Template**: Select, Phase 1 có một mẫu "Super" (bộ cột mặc định theo thứ tự trong `COSTCENTER-UI.md`, bỏ cột chưa có dữ liệu). Cấu trúc sẵn để thêm mẫu (lưu localStorage).
2. **Date Range**: RangePicker `yyyy-mm-dd`, chỉ cho chọn trong khoảng ngày của dữ liệu, mặc định 8 ngày cuối có dữ liệu. Icon ? giải thích "Ngày cài đặt (cohort) cho các chỉ số LTV / ROAS / RR; ngày phát sinh cho Cost, DAU, doanh thu ngày".
   - Ba checkbox như Cost Center (Include k-factor, Include Third-party Cost in ROAS, Use Probabilistic On for Applovin): hiện nhưng **disabled**, tooltip "Chưa hỗ trợ trên UA Center".
   - Thêm: **Store fee %** (InputNumber 0–100, bước 0.5, mặc định 0), cùng hàng các checkbox, icon ? "Phần store giữ lại, trừ vào mọi doanh thu IAP".
3. **Filters**:
   - Dòng dimension: [Select a dimension: Ad Network, Country, Campaign] [equals | not equal] [Enter filters: Select mode multiple, giá trị lấy từ dữ liệu, có tìm] [⊖] [⊕].
   - Dòng metric: [Select a metric: mọi chỉ số đang có] [between] [Min] ~ [Max] [⊖] [⊕]. Lọc metric áp trên **dòng cấp cao nhất** của cách nhóm hiện tại (ví dụ View Default: giữ network có Cost trong khoảng). Chưa kiểm cách Cost Center áp, ghi lại nếu thấy khác.
   - Nhiều dòng = điều kiện AND.
4. **Run Report** (primary). Đổi form không tự chạy; bấm Run mới tính lại. Đang tính: nút loading, bảng overlay loading.

Trạng thái form + view + nhóm + cột hiện + sắp xếp lưu trên URL (query string, mã hoá base64 JSON như Cost Center: `dimensionsFilters=...&dateRange=...`), copy link gửi người khác là thấy đúng màn hình.

#### Thanh công cụ (ảnh `02`, `13`)
- Trái: `Campaign:` Segmented [All | Running | Not running | Unknown] (luật suy trạng thái ở `DATA.md`).
- Phải: `View:` Segmented [Default | Country] (SKAN ẩn tới khi có iOS); nút `✦ AI` (Phase 1: mở Drawer phải "AI Chat" với ô nhập bị khoá + dòng "Sắp có"); Export CSV (tooltip "Export CSV"); Refresh (tải lại dữ liệu và chạy với form hiện tại: nếu form đang hợp lệ và khác báo cáo trên màn hình thì báo cáo đổi theo form); Full screen / Zoom out.
- View Default = nhóm Ad Network › Campaign › Country › Date. View Country = Country › Ad Network › Campaign › Date. Người dùng đổi nhóm tự do trong side bar Columns → Row Groups (kéo thả, × để bỏ cấp, thêm cấp bằng kéo cột chiều vào); khi đó segmented View không chọn mục nào.

#### Bảng (phần quan trọng nhất)
Theo đúng số đo trong `COSTCENTER-UI.md`:
- Cột nhóm ghim trái (300px), tiêu đề ghép tên các cấp ("Ad Network, Campaign, Country, Date") + icon ⇄ "Expand all visible groups" + ⋮.
- Ô theo cấp: Network có icon network bên phải (icon tự làm: vòng tròn màu + chữ cái đầu; không lấy icon của Cost Center); Campaign chữ xanh `#1677ff`, chấm trạng thái (xanh Running, xám Not running; đỏ dành cho cảnh báo Phase 2), icon copy tên (bấm copy, toast "Copied"); Country cờ emoji + `Tên (MÃ)`; Date `yyyy-mm-dd (Ddd)`.
- Dòng cha = số gộp đúng: cộng cột thô rồi mới chia (`DATA.md`), không cộng tỉ lệ. Áp quy tắc độ chín cohort.
- Header 2 dòng (tiền tố nghiêng xám + tên), icon ? tooltip giải thích, icon sắp xếp + số thứ tự khi sắp nhiều cột (Shift+click), icon lọc, ⋮.
- Menu ⋮: Sort Ascending / Descending, Clear Sort, Pin Column ›, Autosize This Column, Autosize All Columns, Choose Columns.
- Bộ lọc số trong cột + tab Filters ở side bar.
- Side bar phải: tab Columns (Row Groups, ô Search, checkbox ẩn / hiện, kéo đổi thứ tự) và Filters.
- Sắp xếp mặc định Cost giảm dần; trong cấp Date luôn giữ ngày mới nhất trên cùng.
- Tô màu: data bar / heatmap theo bảng hue, so với các dòng cùng cấp cùng cha; dòng Total không tô. Chữ trắng khi ô đậm.
- Định dạng số đúng như `COSTCENTER-UI.md` (tiền ≥ 1,000 không lẻ, dưới 1,000 tối đa 3 lẻ…).
- Ô trống khi không có số (không hiện 0 cho tỉ lệ chia 0, không hiện N/A).
- Form không chạy truy vấn mà link không chứa nguyên vẹn được (giá trị lọc dài quá 256 ký tự, quá 200 giá trị một dòng, quá 20 dòng lọc, hoặc tổng quá dài cho link): Run Report bị khoá và form ghi rõ điều kiện nào vượt giới hạn. Không bao giờ tự bỏ điều kiện rồi chạy rộng hơn.
- Dòng **Total** ghim dưới. Khi lọc số trong một cột (phễu ở header hoặc tab Filters), Total = tổng các dòng cấp trên cùng còn lại sau lọc (cộng dòng lá, mỗi lá một lần, rồi mới chia), trên màn hình và trong CSV. Bộ lọc cột này không lưu vào URL.
- Phân trang theo dòng cấp cao nhất: 50 / trang, chọn 10 / 20 / 30 / 50 / 100.
- Dòng cao 41px, header 48px, font bảng IBM Plex Sans 14px (tải bằng `next/font/google`).
- Sáng / tối: dùng `theme.darkAlgorithm` của antd và chế độ tối của AG Grid, đối chiếu ảnh `17`.

#### Mini chart (ảnh `09`, `10`)
- Mọi ô chỉ số ở dòng không phải Date có icon line chart nhỏ màu xanh ở mép phải (hiện khi có số).
- Bấm: Popover ~280×120, tiêu đề tên chỉ số, line `#2196f3` có chấm tại mỗi ngày trong Date Range, trục X ngày, trục Y 3–4 mốc định dạng theo chỉ số. Số mỗi ngày tính từ đúng tập dòng lá của ô đó, lọc theo từng ngày (chỉ số mốc Dn vẫn theo luật độ chín).

#### Full screen (ảnh `13`)
Khung bảng phủ toàn cửa sổ (position fixed, z-index trên sider), gồm thanh công cụ + bảng + phân trang. Icon đổi thành compress ("Zoom out"); Esc hoặc bấm lại để thoát. Giữ nguyên trạng thái mở nhóm, cuộn, sắp xếp.

#### Export CSV
Khi bỏ hết Row Groups, bảng là các dòng chi tiết: bốn cột Date, Ad Network, Campaign, Country hiện ra (ghim trái) để phân biệt từng dòng, và CSV xuất đủ các dòng đó kèm bốn cột này; dòng cuối ghi `Total` ở cột đầu.

Nút Export chỉ bật khi báo cáo trên màn hình đã tải xong cho đúng truy vấn hiện tại (trong lúc tải, bảng còn hiện số của báo cáo trước nên không cho xuất).

Xuất đúng những gì đang thấy: các cột đang hiện, theo thứ tự hiện, dòng đã lọc và sắp xếp, dữ liệu theo cấp đang mở (giống AG Grid `exportDataAsCsv` với `processRowGroupCallback`), số thô chưa định dạng, có dòng Total. Tên file `<game>_campaign_<from>_<to>.csv`.

### Không làm ở Phase 1
Ad Group Intel, Activity Logs, AI Chat thật, sửa Bid, cột Budget / Benchmark / Predict, SKAN, cảnh báo, nối Databuckets live, đăng nhập, các trang khác trong menu.

## Thứ tự build
1. Khởi tạo Next.js + TS strict + antd + AG Grid Enterprise + Vitest + Playwright + ESLint. Font IBM Plex Sans. CSV mẫu trong `data/`, khai báo ở `data/games.json`, trả qua route `/data/<file>` có kiểm quyền theo game (không chép vào `public/`).
2. **Data layer** `src/lib/data/`: interface `DataSource { listGames(); load(game, { from, to, network?, campaign?, country? }) → LeafRow[] }`, `CsvSnapshotSource` (đọc CSV, chuẩn hoá kiểu số, kiểm cột bắt buộc, báo lỗi rõ khi thiếu cột). Hàm chuẩn hoá dòng (`toLeafRow`) viết một lần, dùng chung cho CSV và API sau này. Tạo sẵn khung `DatabucketsSource` + API route `src/app/api/report/route.ts` theo luồng ở `DATA.md` mục Phase 2, chưa bật (trả 501 khi chưa có `DATABUCKETS_MCP_URL` và token); trình duyệt chỉ gọi `/api/report`, không gọi thẳng Databuckets.
3. **Metrics** `src/lib/metrics/`: registry chỉ số (id = `field` Cost Center, tên, tiền tố header, công thức trên tổng, mốc Dn, định dạng, kiểu tô, hue, help, `available`), hàm gộp nhóm nhiều cấp, độ chín cohort, store fee, trạng thái campaign. Hàm thuần, test trước (xem Kiểm số).
4. **Khung app**: sider, header, footer, trang All Apps, route game, sáng / tối.
5. **Form + toolbar**: Template, Date Range, Store fee, Filters, Run Report, Campaign / View segmented, đồng bộ URL.
6. **Bảng**: cột, nhóm, ô theo cấp, tô màu, định dạng, header, menu, side bar, Total, phân trang.
7. **Mini chart, Full screen, Export CSV, Refresh, AI drawer giả**.
8. **Kiểm tra**: Playwright smoke + so ảnh với `reference/screenshots` (đặt viewport 1920×1080, chụp và để người xem so cạnh nhau), rà code, bảo mật, hiệu năng.

## Kiểm số (tiêu chí nghiệm thu)
- **Golden test mức lá**: với mọi dòng lá trong CSV mẫu, app tính LTV_Dn, ROAS_Dn, RRate_Dn, eCPI, RPDAU, IPDAU, Paid_Rate… (store fee 0, chưa áp độ chín) phải khớp cột tỉ lệ Databuckets xuất kèm tới 6 chữ số thập phân.
- **Gộp nhóm**: tổng Cost, Installs, Attributed Installs, Acc. Revenue ở dòng Total = tổng cột tương ứng trong CSV. Tỉ lệ ở dòng cha = tính lại từ tổng, có test chứng minh không phải trung bình tỉ lệ con.
- **Độ chín**: test một nhóm có cohort chưa đủ 7 ngày: LTV D7 chỉ dùng cohort đủ tuổi; không cohort nào đủ tuổi thì ô trống.
- **Store fee**: fee 15% làm IAP giảm đúng 15%, ad revenue không đổi.
- **Hiệu năng**: 20.000 dòng lá, chạy report và mở nhóm dưới 1 giây trên máy dev.
- **Giao diện**: đặt cạnh ảnh `02`, `05`, `09`, `10`, `13`: bố cục, màu ô, định dạng số, cỡ dòng khớp bằng mắt.

## Phase 2 (ghi lại để thiết kế không chặn đường)
- `DatabucketsSource` live: gửi QueryModel của insight (đã gắn biến) lên Databuckets qua MCP (`run_query` → `fetch_results`), qua API route phía server, cache theo (game, range, bộ lọc). Sau này: đăng nhập Google, mỗi người nhập API Token MCP một lần, cache giữ nguyên. Chi tiết ở `DATA.md`.
- Ad Group Intel (dùng `l2_perf_creative`), Activity Logs, AI Chat nối Claude với dữ liệu đang xem.
- Cảnh báo (chấm đỏ), Budget / Bid từ API network, Predict (mô hình trong `ua-prediction-model.md` của Project UA Center), SKAN khi có iOS.
- Các trang khác của menu (Creative Center, Site ID Center, Release Intel) dùng lại `report-grid`.
