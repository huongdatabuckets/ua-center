# Cost Center · Campaign Center: số đo kỹ thuật (ghi ngày 18/12/2026)

Đo trực tiếp trên `dash.costcenter.net/.../roas-by-campaign` (app Swarm Loop và Arrow Out Puzzle, org Super Game), viewport 1920×1080. Ảnh nằm trong `screenshots/`. Chỉ đọc, không tải gì từ Cost Center.

## Thư viện Cost Center đang dùng
- **Ant Design 5** (token mặc định) cho layout, form, tabs, segmented, select, date picker.
- **AG Grid Enterprise**, theme Quartz (API theming mới), `rowModelType: serverSide`, side bar Columns + Filters, row grouping, integrated charts (`enableCharts`), cell selection.

## Token giao diện (đo bằng getComputedStyle)
| Thành phần | Giá trị |
|---|---|
| Nền trang (`ant-layout`) | `#f5f5f5` |
| Font chung | `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif`, 14px / 22px, màu `rgba(0,0,0,0.88)` |
| Màu chính | `#1677ff` (antd colorPrimary), border radius 6px |
| Sider | nền `#001529`, rộng 210px, chữ `rgba(255,255,255,0.65)`; mục đang chọn nền `#1677ff`, chữ trắng, bo 8px, cao 40px |
| Header | trắng, cao 64px, bóng `0 1px 4px rgba(0,21,41,0.08)`; bên phải: nút sáng/tối, chuông, avatar + tên |
| Card nội dung (tab content) | trắng, bo 8px, bóng antd mặc định (`0 1px 2px rgba(0,0,0,.05), 0 1px 6px -1px rgba(0,0,0,.03), 0 2px 4px rgba(0,0,0,.03)`) |
| Tabs | kiểu card: tab chọn nền trắng chữ `#1677ff`, tab khác nền `rgba(0,0,0,0.02)` |
| Segmented (Campaign / View) | nền `#f5f5f5`, mục chọn nền trắng |
| Alert vàng đầu trang | nền `#fffbe6`, bo 8px, padding 8px 12px (Phase 1 không cần) |
| Nút Run Report | primary `#1677ff`, bo 6px, cao 32px |

## Bảng (AG Grid)
| Thuộc tính | Giá trị |
|---|---|
| Font bảng | `IBM Plex Sans` (Google Font), 14px; header 500 |
| Màu chữ | `#181d1f`; viền `color-mix(#181d1f 15%)`; accent `#2196f3` |
| Cao dòng | 41px; cao header 48px, header cho phép xuống dòng (`wrapHeaderText`) |
| Padding ô | `--ag-cell-horizontal-padding: 12px`, thụt mỗi cấp nhóm 14px |
| Bo khung | 8px |
| Hover dòng | `color-mix(#2196f3 8%)`; dòng chọn 12% |
| Side bar | rộng 250px, 2 tab dọc ở mép phải: Columns, Filters |
| Cột nhóm (auto group) | ghim trái, rộng 300 (min 160), tiêu đề ghép tên các chiều: "Ad Network, Campaign, Country, Date"; icon ⇄ = "Expand all visible groups" |
| Cột chỉ số | min 140, sortable, resizable, filter số (`agNumberColumnFilter`), menu ⋮ |
| Sắp xếp mặc định | Cost giảm dần. Cấp Date bên trong nhóm không sắp theo chỉ số, giữ ngày mới nhất lên trên |
| Phân trang | 50 dòng/trang, chọn 10 / 20 / 30 / 50 / 100; "1 to 50 of 112", "Page 1 of 3" |
| Dòng Total | ghim dưới cùng, chữ đậm |
| Tự co cột | `autoSizeStrategy: fitCellContents` |

### Menu ⋮ của cột
Sort Ascending / Descending, Clear Sort, Pin Column ›, Autosize This Column, Autosize All Columns, Choose Columns. (Cost Center bỏ mục Reset Columns.)

### Lọc trong cột
Icon phễu cạnh tên cột mở bộ lọc số: toán tử (Equals, Not equal, Greater than, Less than, In range, Blank…) + ô "Filter…". Tab Filters ở side bar liệt kê mọi cột để lọc.

### Tab Columns ở side bar
Ô "Row Groups" ở trên (kéo thả để đổi thứ tự, nút × để bỏ một cấp; cấp đầu có mũi tên sắp xếp). Dưới là ô Search và danh sách checkbox mọi cột (Date, Ad Network, Campaign, Country, rồi các chỉ số), kéo để đổi thứ tự.

## Tô màu ô
Hai kiểu, tính cho từng cột, so với các dòng **cùng cấp cùng cha** (ví dụ các campaign trong một network):

1. **Data bar** (cột khối lượng): `background-image: linear-gradient(to right, #dbedfa p%, white 0%)`, `p = giá trị / max cùng cấp × 100`.
   Ví dụ đo được: cost 1,079 / max 1,144 = 94%.
2. **Heatmap** (cột tỉ lệ): nền `color-mix(in srgb, hsl(H, 65%, 45%) p%, nền)`, `p = giá trị / max cùng cấp × 100`. Ô càng đậm thì chữ chuyển trắng (Cost Center dùng animation theo `--metric-alpha`; tạm lấy ngưỡng p ≥ 65%, chỉnh lại khi so ảnh).
   Ví dụ: SKAN eCPI 8.173 / max 9.951 = 82%.
3. Ô trống / 0: không tô.

| Cột (`field` Cost Center) | Kiểu | Hue H |
|---|---|---|
| spend, installs, attinstalls, skaninstalls | bar | |
| adrevenue, iaprevenue, medadrevenue, mediaprevenue, paidusers, extraiaprevenue | bar | |
| ecpi, attecpi, skanecpi | heat | 190 |
| d0ltv … d14ltv | heat | 165 |
| d0roas … d14roas | heat | 340 |
| d1 … d14 (RR) | heat | 208 |
| activeusers (DAU) | heat | 175 |
| ocvr (IPM) | heat | 65 |
| ecpm | heat | 80 |
| aduv24h | heat | 127 |
| rpm, interrpm, rewardrpm | heat | 270 |
| interipdau, rewardipdau | heat | 315 |
| interrpdau, rewardrpdau | heat | 290 |
| advertisingoptinrate | heat | 260 |
| Chưa đo được (không có số lúc đo) | duration, sessions, ctr, clicks, ecpc, cvr, rpdau, ipdau, Ad/IAP LTV, paidrate, arppu, iaprpdau | Tạm: rpdau 290, ipdau 315, Ad/IAP LTV 165, còn lại 210. Ghi vào OPEN-QUESTIONS |

## Định dạng số (đọc từ ảnh)
- Tiền: `$` + phân cách nghìn bằng dấu phẩy. Từ 1,000 trở lên: không lẻ (`$1,079`). Dưới 1,000: tối đa 3 chữ số lẻ, bỏ số 0 cuối (`$2.98`, `$1.333`, `$418.504`, `$0.045`).
- Phần trăm: 2 chữ số lẻ (`54.32%`, `100%`).
- Số đếm: phân cách nghìn (`1,085`).
- IPM, IPDAU: 2 chữ số lẻ.
- Ngày ở cột nhóm: `2026-12-13 (Sun)`. Quốc gia: cờ + `United States (US)`.

## Header cột chỉ số
- Tên 2 dòng: dòng trên nghiêng xám là tiền tố (`Ad Network`, `Attributed`, `SKAN`), dòng dưới là tên chính (`Installs`, `eCPI`).
- Icon ? cạnh tên: tooltip giải thích chỉ số.
- Khi đang sắp xếp: mũi tên ↓ / ↑ và số thứ tự sắp xếp.
- Icon phễu (lọc) và ⋮ (menu) bên phải.
- Chỉ số tự tạo / extra: chữ tiêu đề màu tím `#9c27b0`.

## Ô ở cột nhóm theo cấp
- Network: tên + icon network ở mép phải ô.
- Campaign: tên màu xanh link (mở trang campaign trên network, tab mới), chấm tròn đỏ (cảnh báo), icon copy tên, ở cột Bid có bút chì sửa bid.
- Country: cờ + tên + mã.
- Date: `yyyy-mm-dd (Thứ)` + icon nhỏ màu xanh (log hoạt động ngày đó).
- Mũi tên › / ⌄ để mở nhóm; dòng đang chọn viền xanh.

## Thanh công cụ trên bảng
- Trái: `Campaign:` segmented [All | Running | Not running | Unknown].
- Phải: `View:` segmented [Default | Country | SKAN]; nút `✦ AI` (mở khung AI Chat bên phải màn hình); Export CSV; Export SKAN CSV; Refresh; Full screen (đổi thành "Zoom out" khi đang phóng).
- View Default = nhóm Ad Network › Campaign › Country › Date. View Country = Country › Ad Network › Campaign › Date.
- Full screen: khung bảng phủ toàn cửa sổ (che cả sider và form), giữ thanh công cụ ở trên, phân trang ở dưới.

## Mini chart
- Ô chỉ số có icon biểu đồ nhỏ màu xanh ở mép phải (line chart; cột SKAN Installs dùng bar chart).
- Bấm icon: popover trắng ~280×120px, tiêu đề tên chỉ số, đường xanh `#2196f3` có chấm tròn tại mỗi ngày, trục X các ngày trong khoảng, trục Y 3–4 mốc.

## Form trên bảng (tab Campaign Intel)
- Template (Select, một mẫu "Super" = bộ cột).
- Date Range (RangePicker `yyyy-mm-dd → yyyy-mm-dd`, icon ?), checkbox: Include k-factor, Include Third-party Cost in ROAS, Use Probabilistic On for Applovin.
- Filters: dòng dimension [Select a dimension ▾][equals | not equal ▾][Enter filters ▾ chọn nhiều][⊖][⊕]; dòng metric [Select a metric ▾][between ▾][Min] ~ [Max][⊖][⊕]. Dimension có: Ad Network, Country, Campaign, Ad Group, Install App Store.
- Nút Run Report.
- Tabs trên cùng: Campaign Intel | Ad Group Intel | Activity Logs.

## Danh sách cột template "Super" (thứ tự gốc, app Swarm)
Chiều: adnetwork, campaign, country, date.
Chỉ số: bid, totalbudget, dailybudget, spend (Cost), installs (Installs), attinstalls (Attributed Installs), ecpi, attecpi, d0ltv, d1ltv, d3ltv, d7ltv, d14ltv, d0roas, d1roas, d2roas, d3roas, d7roas, d14roas, d1 (RR D1), d2, d3, d7, d14, adrevenue (Acc. Ad Revenue), iaprevenue (Acc. IAP Revenue), medadrevenue (Ad Revenue), mediaprevenue (IAP Revenue), activeusers (DAU), duration (Play Time), sessions, ocvr (IPM), ecpm, cvr (CTI), impressions, ctr, clicks, ecpc, rpdau, ipdau, d1adltv, d3adltv, d7adltv, d14adltv, d1iapltv, d3iapltv, d7iapltv, d14iapltv, aduv24h (Ad LTV 24h), rpm, paidusers (Daily Paid Users), paidrate, interipdau, interrpm, interrpdau, rewardipdau, rewardrpm, rewardrpdau, banneripdau, bannerrpm, bannerrpdau, openipdau, openrpdau, advertisingoptinrate (AdvertisingID %), arppu, extraiaprevenue, medextraiaprevenue, iaprpdau, benchmark, predict, update.
App iOS có thêm: skaninstalls, skanecpi, skanminroas, skanmaxroas, skanroas.
