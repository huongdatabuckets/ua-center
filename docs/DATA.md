# Campaign Center · Dữ liệu

## Nguồn
Số đã được Databuckets tính sẵn trong insight **ROAS by campaign · cohort (L2)** của từng game (bộ UA Center, sinh bằng `gen_l2_insights.lua`, cùng bộ cột cho mọi game):

| Game | Org | Insight | Bundle |
|---|---|---|---|
| Slice Master | Super Game (10064) | 81523 | `com.sg.slice.master.drop.fest.jam` |
| Last Combat | Super Game (10064) | 81503 | `com.sg.lastaura.army.zombie.shooter` |
| Swarm Loop | Super Game (10064) | 80803 | `com.sg.swarm.loop.block.rush.puzzle` |

Mỗi dòng kết quả là một ô lá: **network × campaign × country × date**. `date` là ngày cài (ngày cohort) cho các cột cohort, và là ngày phát sinh cho cost và các cột theo ngày (DAU, RPDAU…). App không tính lại từ raw: chỉ đọc bảng lá này, rồi cộng và chia ở mọi cấp nhóm.

### Phase 1: file CSV xuất từ insight
1. Mở insight trên app.databuckets.com, đặt biến:
   - `Install Range` = khoảng ngày muốn xem (yyyymmdd, ví dụ 20261129–20261217). Install Time và Cohort Time tự theo.
   - `Store fee %` = **0** (app tự trừ phí store ở phía giao diện).
   - Network, Campaign, Country để trống.
2. Run, rồi bấm Download CSV ở bảng kết quả (Databuckets chuẩn bị file rồi tải về). Đặt tên `data/<game>_<from>_<to>.csv`, ví dụ `data/slicemaster_20261129_20261217.csv`.
3. App đọc mọi file trong `data/` (khai báo trong `data/games.json`) và cho nạp thêm file bằng nút "Nạp CSV".

### Phase 2: gọi thẳng API Databuckets (giống giao diện app.databuckets.com)
Đọc từ code giao diện Databuckets ngày 18/12/2026. Giao diện Databuckets gọi một API riêng (base URL là một AWS Lambda function URL ở eu-west-1, lấy trong bundle `app.databuckets.com`, đưa vào `.env.local` là `DATABUCKETS_API_URL`). Mọi lệnh gửi header `Authorization: Bearer <db_token>`, body JSON:

| Endpoint | Gửi | Dùng để |
|---|---|---|
| `GET /get_insight?insight_id=` | | lấy QueryModel của insight (steps, `variable_definitions`, `variable_values`) |
| `POST /get_query_result2` | `{org_id, query}` | lấy kết quả đã cache của đúng query này (404 khi chưa có) |
| `POST /run_insight2` | `{org_id, query, skip_save, is_extended}` | chạy query, trả JSON có cột, dòng, `steps`, `eql` |
| `POST /run_insight2_csv` | như trên | chạy và trả **URL file CSV** đã chuẩn bị (cho kết quả lớn) |
| `GET /get_field_values` | dataset, field | danh sách giá trị cho ô lọc (Network, Campaign, Country) |

Luồng app (y như giao diện Databuckets làm):
1. Server lấy QueryModel của insight game (`get_insight`, cache theo `modified_date`).
2. Gắn biến: `Install Range` = [from, to] (số yyyymmdd); `Install Time` = from → to + 1 ngày; `Cohort Time` = from → to + 31 ngày; `Store fee %` = 0; `Network` / `Campaign` / `Country` = giá trị lọc dimension của form (rỗng = tất cả). Thay `variable_values` trong query, không sửa steps.
3. Gọi `get_query_result2`; không có cache thì `run_insight2` với `skip_save: true` (không ghi đè insight gốc). Kết quả lớn dùng `run_insight2_csv` rồi tải file từ URL trả về.
4. Chuẩn hoá về đúng `LeafRow` như file CSV (cùng alias cột), trả cho trình duyệt. Phần tính chỉ số, gộp nhóm, độ chín, tô màu dùng lại y nguyên.

Khác giao diện Databuckets ở một điểm: Databuckets dựng bảng nhiều cấp (Nested) bằng cách chạy thêm một query cho mỗi cấp cha. Campaign Center chỉ chạy **một** query ở mức lá rồi tự gộp trên trình duyệt, nên mở nhóm, đổi Row Groups, Total, mini chart không phải gọi lại API.

Token và bảo mật:
- Token chỉ ở phía server (API route Next.js `src/app/api/report/route.ts`), không bao giờ gửi xuống trình duyệt, không ghi log.
- Token là token phiên của người dùng (`db_token` sau khi đăng nhập Databuckets). App dùng thật cần một trong hai cách, chờ team Databuckets chốt (OPEN-QUESTIONS #2):
  - Đăng nhập UA Center bằng tài khoản Databuckets, server dùng `db_token` của chính người đó (quyền xem theo đúng quyền trên Databuckets).
  - Hoặc một token dịch vụ cho mỗi org (vd MCP token, nếu API chấp nhận).
- Thông tin cấu hình mỗi game nằm trong `data/games.json`: `orgId`, `insightId`.

## Cột bảng lá (alias trong insight)
Chiều: `network`, `campaign`, `country`, `date` (số yyyymmdd).

Cột cộng được (cộng thẳng khi gộp nhóm):

| Alias | Nghĩa | Theo |
|---|---|---|
| `costs` | chi phí UA (USD) | ngày phát sinh |
| `install_adnetwork` | install network báo | ngày |
| `install_att` | install AppsFlyer (mẫu số LTV, RR, Paid Rate) | ngày cài |
| `impressions`, `clicks` | của network | ngày |
| `Ad_rev_Dn`, `IAP_rev_Dn` (n = 0,1,2,3,7,14,30) | doanh thu cộng dồn của cohort từ ngày 0 đến ngày n | ngày cài |
| `users_Dn` | user cohort còn hoạt động ở ngày n | ngày cài |
| `acc_ad_rev`, `acc_iap_rev` | doanh thu cộng dồn của cohort đến hôm nay | ngày cài |
| `cohort_paid_users` | số AF ID trả tiền của cohort | ngày cài |
| `dau` | user-ngày hoạt động | ngày phát sinh |
| `session_total`, `time_total` (giây) | phiên, thời gian chơi | ngày |
| `ad_rev`, `ad_cnt` | doanh thu, lượt hiển thị ad trong ngày | ngày |
| `inter_rev/cnt`, `reward_rev/cnt`, `other_rev/cnt` | theo định dạng ad | ngày |
| `iap_rev`, `iap_cnt`, `daily_paid_users` | IAP trong ngày | ngày |

Cột không cộng: `cohort_age` = số ngày cohort đã đi được tính đến ngày dữ liệu cuối. Gộp nhóm thì không dùng trực tiếp, xem "Độ chín cohort".

CSV còn có các cột tỉ lệ Databuckets đã tính sẵn ở mức lá (LTV_D0, ROAS_D0, RRate_D1…). App **không đọc** các cột này để hiển thị; chỉ dùng trong test để đối chiếu.

## Phí store
`Store fee %` nhập ở form (mặc định 0, bước 0.5). Mọi cột IAP nhân `(1 − fee/100)` trước khi tính: `IAP_rev_Dn`, `acc_iap_rev`, `iap_rev`, và mọi chỉ số dùng chúng (LTV, ROAS, ARPPU, IAP RPDAU, Total RPDAU).

## Độ chín cohort (bắt buộc)
Chỉ số mốc Dn (LTV Dn, ROAS Dn, RR Dn, Ad/IAP LTV Dn) ở một dòng nhóm chỉ lấy các dòng lá có `cohort_age ≥ n`, cả tử số và mẫu số (install_att, cost). Không có dòng lá nào đủ tuổi thì ô để trống. Cost Center cũng để trống LTV D7 / ROAS D7 khi chưa cohort nào đủ 7 ngày.

## Chỉ số (cột Cost Center ↔ công thức trên tổng)
Ký hiệu: Σx = tổng cột x trên các dòng lá của nhóm; Σᵐx = tổng chỉ trên dòng lá đủ tuổi cho mốc đó; `days` = số ngày khác nhau trong nhóm.

| Cột Cost Center (`field`) | Tên hiện | Công thức | Định dạng | Tô |
|---|---|---|---|---|
| spend | Cost | Σcosts | usd | bar |
| installs | Ad Network Installs | Σinstall_adnetwork | int | bar |
| attinstalls | Attributed Installs | Σinstall_att | int | bar |
| ecpi | Ad Network eCPI | Σcosts / Σinstall_adnetwork | usd | heat 190 |
| attecpi | Attributed eCPI | Σcosts / Σinstall_att | usd | heat 190 |
| dNltv (N = 0,1,3,7,14; ẩn 2, 30) | LTV DN | (ΣᵐAd_rev_DN + ΣᵐIAP_rev_DN) / Σᵐinstall_att | usd | heat 165 |
| dNroas (N = 0,1,2,3,7,14; ẩn 30) | ROAS DN | 100 × (ΣᵐAd_rev_DN + ΣᵐIAP_rev_DN) / Σᵐcosts | pct | heat 340 |
| dN (N = 1,2,3,7,14; ẩn 0, 30) | RR DN | 100 × Σᵐusers_DN / Σᵐinstall_att | pct | heat 208 |
| adrevenue | Acc. Ad Revenue | Σacc_ad_rev | usd | bar |
| iaprevenue | Acc. IAP Revenue | Σacc_iap_rev | usd | bar |
| medadrevenue | Ad Revenue | Σad_rev | usd | bar |
| mediaprevenue | IAP Revenue | Σiap_rev | usd | bar |
| activeusers | DAU | Σdau / days | int | heat 175 |
| duration | Play Time | Σtime_total / Σdau / 60 (phút / DAU) | d2 | heat (chưa đo) |
| sessions | Sessions | Σsession_total / Σdau | d2 | heat (chưa đo) |
| ocvr | IPM | 1000 × Σinstall_adnetwork / Σimpressions | d2 | heat 65 |
| ecpm | eCPM | 1000 × Σcosts / Σimpressions | usd | heat 80 |
| cvr | CTI | 100 × Σinstall_adnetwork / Σclicks | pct | heat |
| impressions | Impressions | Σimpressions | int | bar |
| ctr | CTR | 100 × Σclicks / Σimpressions | pct | heat |
| clicks | Clicks | Σclicks | int | bar |
| ecpc | eCPC | Σcosts / Σclicks | usd | heat |
| rpdau | RPDAU | Σad_rev / Σdau | usd | heat 290 |
| ipdau | IPDAU | Σad_cnt / Σdau | d2 | heat 315 |
| dNadltv (1,3,7,14) | Ad LTV DN | ΣᵐAd_rev_DN / Σᵐinstall_att | usd | heat 165 |
| dNiapltv (1,3,7,14) | IAP LTV DN | ΣᵐIAP_rev_DN / Σᵐinstall_att | usd | heat 165 |
| rpm | RPM | 1000 × Σad_rev / Σad_cnt | usd | heat 270 |
| paidusers | Daily Paid Users | Σdaily_paid_users | int | bar |
| paidrate | Paid Rate | 100 × Σcohort_paid_users / Σinstall_att | pct | heat |
| interipdau / interrpm / interrpdau | Inter. IPDAU / RPM / RPDAU | Σinter_cnt/Σdau; 1000×Σinter_rev/Σinter_cnt; Σinter_rev/Σdau | d2 / usd / usd | 315 / 270 / 290 |
| rewardipdau / rewardrpm / rewardrpdau | Reward. … | như trên với reward_* | | 315 / 270 / 290 |
| (mới) otheripdau / otherrpm / otherrpdau | Other IPDAU / RPM / RPDAU | như trên với other_* (banner + app open + khác) | | 315 / 270 / 290, ẩn mặc định |
| arppu | ARPPU | Σacc_iap_rev / Σcohort_paid_users | usd | heat |
| iaprpdau | IAP RPDAU | Σiap_rev / Σdau | usd | heat |
| (mới) totalrpdau | Total RPDAU | (Σad_rev + Σiap_rev) / Σdau | usd | heat 290, ẩn mặc định |

Chia cho 0 → để trống (không hiện 0, không hiện ∞).

### Cột Cost Center chưa có dữ liệu (Phase 1 không hiện)
bid, totalbudget, dailybudget, aduv24h (Ad LTV 24h), banner*/open* tách riêng (đang gộp trong other), advertisingoptinrate, extraiaprevenue, medextraiaprevenue, benchmark, predict, update, toàn bộ SKAN (AppsFlyer chưa có iOS). Đặt sẵn trong registry với `available: false` để Phase 2 bật.

## Chiều hiển thị
- **Ad Network**: giá trị thô viết thường (`applovin`, `unity`, `googleadwords_int`, `tiktokglobal_int`, `organic`, `unattributed`…). Map tên hiển thị trong `src/config/networks.ts` (Applovin, Unity, Google, TikTok, Facebook, Mintegral, Organic, Unattributed); giá trị lạ thì viết hoa chữ đầu.
- **Campaign**: tên campaign; `none` → "Organic" (nếu network = organic) hoặc "(none)".
- **Country**: mã AppsFlyer, `UK` → `GB` khi hiện cờ và tên (`United Kingdom (GB)`), `ZZ` → "Unknown". Tên lấy từ `Intl.DisplayNames('en', {type: 'region'})`.
- **Date**: `yyyymmdd` → `yyyy-mm-dd (Ddd)`.

## Trạng thái campaign (bộ lọc Running / Not running / Unknown)
Chưa có dữ liệu trạng thái từ network. Tạm suy từ cost:
- Running: có cost > 0 ở ngày cuối của dữ liệu.
- Not running: có cost trong khoảng nhưng ngày cuối = 0.
- Unknown: không có cost (organic, unattributed, campaign chỉ có install).
Ghi rõ trong tooltip của segmented. Chờ user xác nhận (OPEN-QUESTIONS).

## Lưu ý dữ liệu đã biết
- AppsFlyer raw của Slice Master và Last Combat bắt đầu 29/11/2026; user cài trước đó phần lớn là unattributed.
- Slice Master đang chạy bù tới 17/12, dự kiến xong tối 18/12 (giờ VN). Xuất CSV sau đó.
- Last Combat: `lastcombat_l1_cost` đang tính cost 30/11–06/12 gấp đôi, `l1_af_install` thiếu install vài ngày (chưa sửa). Không dùng Last Combat làm dữ liệu mẫu cho tới khi sửa.
- Swarm: cost từ adnetworks = 0 từ giữa tháng 10/2026.
