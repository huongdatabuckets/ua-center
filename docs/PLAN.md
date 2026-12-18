# Campaign Center · Kế hoạch build Phase 1

Duyệt ngày 18/12/2026. Làm theo "Thứ tự build" trong `SPEC.md`. Nhánh `phase1`, mỗi bước một commit.
Xong bước nào: `npm test && npm run build && npm run lint && npx tsc --noEmit` sạch; bước giao diện chụp 1920×1080 đặt cạnh ảnh tham chiếu.

## Quyết định thiết kế: accumulator cộng được
- Mỗi dòng lá → `Accumulator` gồm tổng thô (costs, install_att, dau…), IAP đã nhân `(1 − fee/100)`.
- Độ chín cohort cũng là phép cộng: với mỗi mốc m ∈ {0,1,2,3,7,14,30}, `mature[m] = {installs, costs, adRev, iapRev, users}`, dòng lá chỉ góp khi `cohort_age ≥ m`. Σᵐ ở dòng cha = tổng Σᵐ của con.
- DAU: accumulator mang tập ngày (hợp khi gộp) để tính `days`.
- `deriveMetrics(acc)` theo registry; chia 0 → `null` (ô trống); tử 0, mẫu > 0 → hiện 0.
- Một hàm dùng chung cho dòng nhóm (`getGroupRowAgg`), Total, lọc metric, mini chart, export.
- AG Grid: `rowData` luôn là dòng lá gốc; nhóm theo các chiều đang bật; nhóm cấp thấp nhất (`leafGroup`) không mở được, nên dòng lá không bao giờ hiện. Mini chart lấy số từng ngày qua `allLeafChildren`.

## Bước 1. Khởi tạo + spike AG Grid
- Next 16 + React 19, TS strict, antd 5.29 (+ `@ant-design/v5-patch-for-react-19`), `@ant-design/nextjs-registry`, `ag-grid-react` + `ag-grid-enterprise` v37, echarts + `echarts-for-react`, papaparse, dayjs, Vitest, Playwright, ESLint.
- Font IBM Plex Sans (`next/font/google`).
- `scripts/copy-data.mjs` (predev / prebuild): đọc `data/games.json`, chép CSV sang `public/data/`; thiếu file thì cảnh báo rõ, không làm hỏng build khi chưa có CSV.
- `tests/fixtures/`: CSV mẫu tự tạo, **chỉ dùng trong test**; bộ sinh 20.000 dòng.
- Spike `src/app/_spike/grid` (xoá cuối bước 6): nhóm 4 cấp với `leafGroup` không mở được, `getGroupRowAgg`, `groupAggFiltering`, `postSortRows` giữ ngày mới nhất trên cùng, Total ghim dưới, export theo cấp đang mở.

### Kết quả spike (18/12/2026, `e2e/grid-spike.spec.ts` 9/9 pass trên 22.800 dòng mẫu)
Đã chạy được trên AG Grid 37, bước 6 làm theo:
- Số gộp: `getGroupRowAgg` cộng accumulator của con (`aggData.__acc`); `grandTotalRow: "pinnedBottom"` dùng cùng hàm, Total khớp tổng.
- **Cột chỉ số phải có `aggFunc`** (tên riêng `"metric"`, `allowedAggFuncs: ["metric"]`), nếu không `groupAggFiltering` không lọc dòng nhóm (lọc ra 0 dòng). Số vẫn do `getGroupRowAgg` tính.
- `valueGetter` phải trả `aggData[key]` cho dòng nhóm (để sắp xếp và lọc đọc được số gộp).
- Cấp thấp nhất: renderer riêng cho cột nhóm, ẩn mũi tên khi `node.leafGroup`; dòng lá không bao giờ hiện.
- `postSortRows` (sửa mảng tại chỗ, theo API của AG Grid) giữ ngày mới nhất trên cùng; nhận cấp Date bằng `node.field === "date"`.
- "Expand all visible groups" = mở thêm **một cấp** cho các nhóm đang hiện trên trang (khớp ảnh `08`): đặt `node.expanded = true` rồi gọi `api.onGroupExpandedOrCollapsed()` một lần.
- Export: dòng nhóm (cả Total) đi qua `processRowGroupCallback`, không qua `processCellCallback`; bỏ dòng lá và dòng có cha đang đóng bằng `shouldRowBeSkipped`.
- DOM v37 khác bản cũ: mỗi `.ag-row` chứa cả ô ghim trái; dòng thường trong `.ag-grid-scrolling-rows`, Total trong `.ag-grid-pinned-bottom-rows`. Selector test/CSS theo cấu trúc này.
- Việc cho bước 6: side bar mặc định có "Pivot Mode" và ô "Values" (`metric(Cost)`), Cost Center không có, nên tắt (`suppressPivotMode`, `suppressValues`) và đưa Row Groups lên trên. Chưa có license thì AG Grid ghi lỗi console, Next dev overlay đếm thành "Issues" (bình thường khi chạy thử).

## Bước 2. Data layer `src/lib/data/` + khung Phase 2
| File | Việc |
|---|---|
| `types.ts` | `LeafRow`, `GameInfo` (thêm `orgId`, `insightId`), `LoadParams { from, to, network?, campaign?, country? }` (mỗi chiều là mảng giá trị, nghĩa "equals"), `DataSource { listGames(); load(game, params) → LeafRow[] }`, `DataLoadError` |
| `csv-columns.ts` | Cột bắt buộc + bảng alias. Một chỗ duy nhất, CSV và API dùng chung |
| `to-leaf-row.ts` | `toLeafRow(record)`: viết một lần, nhận ô dạng chuỗi (CSV) hoặc số (JSON API); chuẩn hoá số, ngày `yyyymmdd`, báo lỗi rõ khi thiếu cột / sai kiểu |
| `apply-load-params.ts` | Lọc khoảng ngày + dimension "equals" trên mảng `LeafRow` (CSV dùng; API thì lọc phía Databuckets qua biến) |
| `csv-snapshot-source.ts` | papaparse → `toLeafRow` → kiểm trùng khoá `network:campaign:country:date` → `apply-load-params` |
| `databuckets/bind-variables.ts` | Hàm thuần: gắn `Install Range` [from, to], `Install Time` from → to+1, `Cohort Time` from → to+31, `Store fee %` = 0, Network / Campaign / Country vào `variable_values`; không sửa steps |
| `databuckets/client.ts` (`server-only`) | Chữ ký các lệnh `get_insight`, `get_query_result2`, `run_insight2` (`skip_save: true`), `run_insight2_csv`; `fetch` truyền vào để test; header `Authorization: Bearer`; không log token |
| `databuckets/databuckets-source.ts` (`server-only`) | `DataSource` theo luồng `DATA.md` Phase 2: lấy QueryModel (cache theo `modified_date`) → gắn biến → cache kết quả hoặc chạy → `toLeafRow`. Phần đọc kết quả chưa biết định dạng thì ném lỗi "chưa hỗ trợ" rõ ràng |
| `src/app/api/report/route.ts` | Kiểm tham số; thiếu `DATABUCKETS_API_URL` hoặc `DATABUCKETS_TOKEN` → **501** `{ success:false, data:null, error }`. Trình duyệt chỉ gọi route này |
| `.env.example` | Tên biến môi trường, không có giá trị thật |

Test viết trước:
- `toLeafRow`: thiếu cột → lỗi nêu tên cột; ô rỗng → 0; chữ rác → lỗi; ngày dạng `20261129.0`; CSV và JSON ra cùng một `LeafRow`.
- CSV: trùng khoá → lỗi; lọc ngày lấy cả hai đầu; lọc dimension.
- `bindVariables`: đúng các mốc ngày (qua cuối tháng / cuối năm), lọc rỗng = tất cả, không sửa object gốc.
- Route: 501 khi chưa cấu hình; 400 khi tham số sai; token không bao giờ có trong response.

### Kết quả bước 2
- Đã đọc insight 81523 (get_insight, chỉ đọc). Tên cột bước cuối khớp đúng `DATA.md` (`cohort_age`, `Ad_rev_Dn`, `IAP_rev_Dn`, `users_Dn`…), nên **bỏ bảng alias**; file đổi tên thành `columns.ts`. Cột tỉ lệ (`LTV_Dn`, `ROAS_Dn`…) và `date_cnt` bị bỏ qua khi đọc.
- Định dạng biến thật: `Install Range` = DoubleNumbers `number_values` [from, to]; `Install Time` / `Cohort Time` = TimeRange `time_range.absolute` ISO nửa đêm UTC; Network / Campaign / Country = MultipleStrings `string_values` (rỗng = tất cả); `Store fee %` = SingleNumber `number_values`. Insight đang có `start_time_fx` / `end_time_fx` tự tính từ Install Range; `bindVariables` ghi giá trị tuyệt đối và để fx = null.
- `cohort_age` trống → `null` (OPEN-QUESTIONS #17); ô số trống → 0.
- Chưa làm cache QueryModel theo `modified_date` (chưa có người dùng thật của DatabucketsSource).
- `parseGamesJson` chuyển sang `scripts/games-schema.mjs` (không phụ thuộc Node) để `copy-data.mjs`, CSV source và route dùng chung.
- Handler tách khỏi route (`src/lib/data/report-api.ts`) để test; route chỉ nối env, `data/games.json`, client.

## Bước 3. Metrics `src/lib/metrics/` + `src/config/` (TDD)
- `config/metrics.ts` (registry đủ cột, kể cả các cột `available:false`), `config/templates.ts` ("Super"), `config/networks.ts`, `config/games.ts`.
- `accumulator.ts`, `derive.ts`, `aggregate.ts`, `campaign-status.ts`, `filters.ts` (dimension equals / not equal, metric ở cấp cao nhất, trạng thái; nhiều dòng = AND), `daily-series.ts`, `format.ts`, `color.ts`, `dimension-labels.ts`.
- Test: golden test mức lá (tới 1e-6; chưa có CSV thật thì `skipIf` + cảnh báo, không coi là pass); Total = tổng các cột CSV; tỉ lệ ở dòng cha ≠ trung bình tỉ lệ con; độ chín (tuổi 3 và 10 với D7, biên n−1 / n, ROAS dùng `mature.costs`, không cohort nào đủ tuổi → null); store fee 15%; `addAccumulators` có tính kết hợp và không sửa input; định dạng số; trạng thái campaign; 20.000 dòng gộp < 200ms.

### Kết quả bước 3
- Accumulator lưu trong một `Float64Array` (tổng cột rồi 5 tổng "đủ tuổi" cho mỗi mốc), đọc qua `sumOf` / `matureOf`. Bản object nhiều khoá chậm gấp 4 lần ngưỡng (790ms cho 20.000 dòng × 4 cấp); bản mảng chạy dưới 200ms (dưới 600ms khi đo coverage).
- `cohort_age` trống: tuổi = số ngày từ `date` tới ngày dữ liệu cuối (OPEN-QUESTIONS #17).
- Registry `src/config/metrics.ts` đủ cột template Super theo thứ tự Cost Center, thêm cột ẩn mặc định của DATA.md (LTV D2/D30, ROAS D30, RR D0/D30, Other IPDAU/RPM/RPDAU, Total RPDAU) và cột chưa có dữ liệu (`available: false`). Mỗi chỉ số có test riêng theo công thức DATA.md.
- Golden test (`src/lib/metrics/golden.test.ts`) chạy với mọi CSV khai báo trong `data/games.json`; thiếu file thì hiện "todo" trong tổng kết, không tính là đạt. Đã chạy thử trên file giả có cột tỉ lệ tính theo `reference/insight-81523-formulas.txt`: đạt, và bắt được một ô lệch 0.01. Biến `GOLDEN_DATA_DIR` cho chạy trên thư mục khác. Databuckets để trống hoặc 0 khi chia cho 0 thì app để trống đều được coi là khớp.
- Không tạo `config/games.ts`: thông tin game nằm ở `data/games.json`; icon / link store làm ở bước 4 nếu cần.

## Bước 4. Khung app
`components/layout/` (AppShell, AppSider, AppHeader, AppFooter, Logo), `app/providers.tsx` (sáng / tối), `app/page.tsx` (All Apps + nút Nạp CSV), `app/apps/[game]/layout.tsx`, `app/apps/[game]/[section]/page.tsx` ("Sắp có"). Playwright + so ảnh `00`, `01`.

### Kết quả bước 4
- Khung: sider tối 210px (thu về 80px), logo riêng của UA Center, "All Apps", khối game (chữ cái đầu, huy hiệu Android, link Google Play), menu 10 mục; header trắng 64px (☰, sáng / tối, chuông, "UA Team"); footer chữ riêng. Footer gộp vào `AppShell`, không tách file `AppFooter`.
- Sáng / tối lưu ở `localStorage` (`ua-center-theme`), đọc bằng `useSyncExternalStore` nên không lệch khi hydrate.
- Dữ liệu phía trình duyệt đi qua `DataProvider` (`useDataSource()`): CSV trong `/data` + file nạp bằng "Load CSV" (`withUploadedRows`, chỉ trong phiên, OPEN-QUESTIONS #14). Lỗi đọc file hiện bằng thông báo có tên file và cột thiếu.
- `data/games.json` đọc phía server qua `src/lib/data/server-games.ts`, dùng chung cho layout game và `/api/report`. Game hay mục không có trả 404; `/apps/<game>` chuyển sang Campaign Center.
- Campaign Center: tab dạng card Campaign Intel / Ad Group Intel / Activity Logs, tab nằm trên URL `?tab=`. Campaign Intel chờ form ở bước 5.
- Menu chỉ gồm các mục trong SPEC; không chép các mục riêng của Cost Center (Bid Automation, A/B Testing, Big Data…).
- Tắt nút dev indicator của Next (`next.config.ts`) vì nó che góc dưới sider trong ảnh chụp.
- Ảnh chụp 1920×1080: `artifacts/step4/` (all-apps, campaign-center, campaign-center-dark).

## Bước 5. Form + toolbar + URL
`components/campaign-center/` (ReportForm, DimensionFilterRow, MetricFilterRow, ReportToolbar, CampaignTabs, useReportState), `lib/url-state/codec.ts` (base64 JSON + type guard). Lọc dimension "equals" truyền vào `DataSource.load`; "not equal" lọc ở `metrics/filters.ts`.

### Kết quả bước 5
- URL là nguồn sự thật của báo cáo (`src/lib/url-state/codec.ts`): `dateRange`, `dimensionsFilters`, `metricsFilters` là base64url JSON như Cost Center; `template`, `storeFee`, `campaign`, `view` là chữ thường. Giá trị mặc định không ghi lên URL. Link sai từng phần thì phần đó về mặc định và trang hiện hộp vàng ghi rõ tham số nào bị bỏ, vì sao.
- Run Report ghi query lên URL (thêm một mục lịch sử, Back quay về lần chạy trước); bấm Run khi form không đổi thì chạy lại. Toolbar Campaign / View áp ngay và thay mục lịch sử hiện tại, không tải lại dữ liệu.
- Form giữ bản nháp (`report-draft.ts`) tới khi bấm Run; dòng lọc chưa điền đủ vẫn hiện nhưng không chạy. Date Range chỉ chọn trong khoảng có dữ liệu, mặc định 8 ngày cuối. Ba checkbox Cost Center hiện nhưng khoá, có tooltip.
- Chọn dòng báo cáo (`src/lib/metrics/report-rows.ts`): lọc dimension → trạng thái campaign (tính trên toàn bộ dữ liệu đã nạp, OPEN-QUESTIONS #13) → lọc metric ở cấp cao nhất của View. "equals" một dòng / chiều được đưa vào `DataSource.load`; trình duyệt vẫn lọc lại mọi điều kiện nên kết quả không phụ thuộc nguồn.
- Chỗ bảng hiện tạm số dòng và số nhóm cấp cao nhất; bước 6 thay bằng bảng. Nút AI, Export CSV, Full screen hiện nhưng khoá tới bước 7; Refresh đã chạy.
- Link chia sẻ chỉ ra đúng số khi người mở có cùng file CSV trong `data/`: CSV nạp bằng "Load CSV" chỉ sống trong phiên trình duyệt (OPEN-QUESTIONS #20).
- Test phụ: tăng `expect.timeout` Playwright lên 15s (dev server biên dịch route lần đầu khi chạy song song); sửa test spike đọc dòng Date trước khi dòng kịp hiện; ngưỡng thời gian của bộ sinh dữ liệu giả nới khi đo coverage.
- Ảnh chụp 1920×1080: `artifacts/step5/` (form, after-run).

## Bước 6. Bảng `components/report-grid/`
ag-setup, theme, column-defs, group-agg, cells (GroupCell, NetworkIcon, MetricCell), headers/MetricHeader, cell-style (max cùng cấp cùng cha, có cache), sort (`postSortRows`), menu, ReportGrid (`ssr:false`), index (API hẹp). So ảnh `02` (đặt Row Groups giống ảnh), `05`, `09`, `13`, `17`, `19`.

### Kết quả bước 6
- Bảng ở `src/components/report-grid/`, phần còn lại của app chỉ dùng `index.tsx` (`next/dynamic`, `ssr:false`). `ag-setup.ts` chỉ đăng ký các module đang dùng thay cho `AllEnterpriseModule`; bản dev thêm `ValidationModule` để AG Grid báo module thiếu.
- Số của nhóm và Total: `getGroupRowAgg` cộng accumulator của con (lá dùng `cachedLeaf`) rồi tính mọi chỉ số từ tổng (`grid-model.ts`). `aggData` để mỗi chỉ số dưới id của nó vì AG Grid sắp / lọc dòng nhóm bằng cách đọc thẳng `aggData[colId]`; accumulator nằm dưới một khoá symbol.
- Tô ô: max của cột trong các dòng cùng cấp cùng cha, cache theo mảng `childrenAfterFilter`; Total không tô, in đậm. Dark mode dùng nền của theme và thanh xanh đậm (`DARK_PAINT`).
- Cột nhóm: Network có vòng tròn chữ cái; Campaign xanh, chấm trạng thái, nút copy ("Copied"); Country cờ + "Tên (MÃ)"; Date "yyyy-mm-dd (Ddd)", cấp Date luôn mới nhất trên; cấp thấp nhất không có chevron, dòng lá không bao giờ hiện. Nút ⇄ mở thêm một cấp cho các nhóm đang thấy.
- Header hai dòng (tiền tố nghiêng xám, tên + ? giải thích); panel Columns và menu dùng tên đầy đủ ("Ad Network Installs") để không trùng. Menu ⋮ theo Cost Center; side bar Columns + Filters; phân trang 50 (10/20/30/50/100).
- URL thêm `groupBy` (khi Row Groups không khớp View có sẵn), `columns` (khi khác mẫu cột), `sort` (khi khác Cost giảm dần). Toolbar View đổi Row Groups; Row Groups tự đặt thì View không chọn mục nào (OPEN-QUESTIONS #21). Lọc metric áp ở cấp nhóm đầu tiên thật sự đang dùng.
- Đang tải lại thì vẫn hiện bảng cũ với lớp "loading" thay vì nháy trống.
- Đã xoá spike (`components/report-grid/spike`, `/dev/grid-spike`, `e2e/grid-spike.spec.ts`); các kiểm tra của nó chuyển sang `e2e/report-grid.spec.ts`, trừ export CSV (bước 7).
- Ảnh 1920×1080 ở `artifacts/step6/`: `02-group-by-date` (so `02`), `expanded` (so `05`), `view-country` (so `09`), `network-level` (cấp Network, tô ô theo cột, so `18`/`19`; Total và phân trang nằm dưới mép màn hình, có test kiểm Total = tổng, ảnh so `13` để bước 7 khi có Full screen), `dark` (so `17`). Badge "Issues" góc trái dưới là của Next dev, đếm các dòng thông báo thiếu licence AG Grid (OPEN-QUESTIONS #1); bản build không có.

## Bước 7. Mini chart, Full screen, Export CSV, Refresh, AI drawer giả
MiniChartPopover, export.ts, FullscreenFrame, AiDrawer. So ảnh `10`, `13`, `15`.

### Kết quả bước 7
- Mini chart (`MetricCell` + `MiniChart`): ô chỉ số ở dòng nhóm trên cấp Date có icon biểu đồ xanh; bấm mở popover tên chỉ số + đường `#2196f3` có chấm mỗi ngày trong Date Range. Số mỗi ngày tính bằng `dailySeries` trên đúng các dòng lá của ô (luật độ chín giữ nguyên). Trục Y ghi gọn không ký hiệu tiền ("1K", "601.333") như ảnh `10` (`formatAxisValue`). ECharts chỉ nạp phần line chart, tải khi mở popover lần đầu. Dòng Date và Total không có icon.
- Export CSV (`report-grid/export.ts`): các cột đang hiện theo thứ tự, dòng đã lọc / sắp, chỉ các nhóm đang mở (không có dòng lá), dòng Total, số thô chưa định dạng. Cột nhóm ghi đường dẫn từ cấp trên ("applovin -> AL_US -> 2026-12-17") để mỗi dòng tự đứng được trong bảng tính (OPEN-QUESTIONS #23). Tên file `<game>_campaign_<from>_<to>.csv`.
- Full screen (`ReportPanel`): chỉ đổi class của khung bọc nên bảng không tạo lại; giữ nhóm đang mở, cuộn, sắp xếp. Phủ cả cửa sổ (che sider, form), toolbar trên, Total + phân trang dưới; icon đổi thành "Zoom out"; Esc hoặc bấm lại để thoát.
- AI Chat (`AiDrawer`): panel phải 380px, tiêu đề "✦ AI Chat" + chọn ngôn ngữ (khoá), ô nhập "Ask me anything about your data" khoá, dòng "coming soon". Trang co lại nhường chỗ (biến CSS `--ua-side-panel-width` trên khung app) thay vì bị che, như ảnh `15`.
- Refresh đã chạy từ bước 5.
- Ảnh 1920×1080 ở `artifacts/step7/`: `10-mini-chart`, `13-full-screen`, `15-ai-chat`.

## Bước 8. Kiểm tra
Playwright smoke + visual (`artifacts/compare/` + trang HTML so cạnh nhau), đo 20.000 dòng < 1 giây, rà soát (code, TypeScript, bảo mật), coverage `lib/` ≥ 80%, chạy lại golden test trên CSV thật.

### Kết quả bước 8
- Hiệu năng (`e2e/perf.spec.ts`, `npm run e2e:perf`): 20.000 dòng lá (10 network × 10 campaign × 25 nước × 8 ngày, cả 20.000 trong Date Range mặc định) nạp bằng Load CSV. Đo trong trình duyệt, theo từng frame, trên bản build production: bấm Run Report (đổi Store fee để mọi accumulator tính lại) tới khi bảng hiện xong khoảng 540 ms; mở một nhóm khoảng 125 ms. Đo 4 lần, ổn định. Trước khi sửa, Run mất 1,1–1,3 giây: AG Grid gộp mọi nhóm của cây, và mỗi nhóm tính sẵn cả ~100 chỉ số. Giờ `groupAgg` chỉ tính chỉ số khi được đọc (getter, nhớ lại kết quả), số vẫn là tổng cột thô rồi mới chia. Bài đo chỉ chạy với `E2E_PROD=1` (build + `next start` ở cổng 3200), vì dev server chậm gấp vài lần. `npm run e2e` thường bỏ qua bài này.
- So ảnh: `npm run compare` sau `npm run e2e` dựng `artifacts/compare/index.html`, 9 cặp ảnh app / ảnh tham chiếu (`01`, `02`, `05`, `09`, `10`, `13`, `15`, `17`, `18`). Ảnh tham chiếu chỉ được liên kết, không chép. Khác biệt đã biết ghi ở OPEN-QUESTIONS #21, #22.
- Rà soát code + bảo mật (agent riêng, đọc diff `main...phase1`): không có mức CRITICAL / HIGH; luật cộng thô rồi chia, luật độ chín, AG Grid chỉ trong `report-grid/`, token chỉ ở server đều giữ đúng. `npm audit --omit=dev`: 0 lỗ hổng. Đã sửa:
  - Export CSV: chữ bắt đầu bằng `= + - @` (tên campaign do bên ngoài đặt) được thêm `'` để Excel / Sheets không chạy như công thức (`csvSafe`).
  - `dataExtent` không còn `Math.min(...dates)` (vỡ stack khi > ~120k dòng); giá trị trống không còn hiện trong "Enter filters" (chọn vào thì báo lỗi params).
  - Ngữ cảnh chỉ số (store fee, ngày dữ liệu cuối) dùng lại khi chỉ đổi toolbar, nên không tính lại mọi dòng lá; bộ nhớ đệm max anh em tách theo ngữ cảnh, nên đổi store fee không dùng nhầm max cũ.
  - URL: base64 dài quá 8.192 ký tự bị từ chối trước khi giải mã; `sort` nhắc một cột hai lần bị bỏ qua (về mặc định).
  - Load CSV từ chối file > 50 MB với thông báo rõ.
  - Run Report với link tự gõ (thứ tự tham số khác) giờ vẫn chạy lại thay vì không làm gì; dữ liệu đang tải của game cũ không hiện nhầm cho game mới.
  - Tách các handler đồng bộ URL của bảng ra `report-grid/useViewSync.ts` (thân `ReportGrid` từ ~120 xuống ~80 dòng).
- Chưa sửa, ghi vào OPEN-QUESTIONS #24–#25: `/api/report` chưa có đăng nhập / giới hạn tần suất (đang trả 501, phải có trước Phase 2); CSV trong `public/data/` ai vào được host cũng tải được.
- Unit test 382 + 1 todo; coverage toàn bộ 94%, `lib/data` 97,3%, `lib/metrics` 99,1%, `lib/url-state` 97,3%. E2E 27/27 (+ bài đo hiệu năng chạy riêng).
- Golden test trên CSV thật: chưa chạy được vì `data/slicemaster_20261129_20261217.csv` chưa có. Test hiện ở trạng thái "todo" (không tính là đạt); tải CSV về `data/` rồi `npm test` là nó tự chạy.

## Rủi ro chính
- AG Grid Enterprise: license / watermark; API v37 thay đổi; lọc cột trên dòng nhóm (`groupAggFiltering`); clientSide khác serverSide của Cost Center.
- Độ chín cohort: lệch 1 ngày (`cohort_age` tính tới ngày nào); áp không đều cho mẫu số / Total / mini chart / export → dùng chung một accumulator.
- Chưa có CSV thật; tên cột CSV có thể khác `DATA.md` (`coh_age` / `cohort_age`, `d0_ad` / `Ad_rev_D0`).
- antd 5 + React 19; hydration với `Intl.DisplayNames`; ảnh tham chiếu là app iOS (có SKAN, alert vàng).
