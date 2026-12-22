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

### Phase 2: Databuckets MCP
Server lấy số qua MCP của Databuckets (`DATABUCKETS_MCP_URL`, vd `https://a0.databuckets.com/mcp`, giao thức MCP Streamable HTTP), xác thực bằng `Authorization: Bearer <token MCP của người đang xem>`. Mỗi token gắn với một organization.

Luồng app:
1. QueryModel của insight mỗi game lưu sẵn ở `queries/<gameId>.json` (`{insight_id, insight_name, modified_date, query}`), chép bằng nút Copy QueryModel trên insight. Insight đổi logic thì chép lại file này. Server kiểm `insight_id` khớp `games.json`.
2. Gắn biến (`bindVariables`), chỉ sửa `variable_values`, không đụng steps: `Install Range` = [from, to] (số yyyymmdd); `Install Time` = from → to + 1 ngày; `Cohort Time` = from → to + 31 ngày; `Store fee %` = 0 (app tự trừ fee); `Network` / `Campaign` / `Country` = giá trị lọc của form (mảng, rỗng = tất cả).
3. Mở một phiên MCP (`initialize`), gọi tool `run_query` với QueryModel đã gắn biến (`skip_save: true`, `org_id` của game, `title` "UA Center · <game> <from>-<to>" để tìm lại bằng `search_results`). Tool trả `result_id`.
4. Đọc toàn bộ kết quả bằng `fetch_results` (`section: "data"`), đi theo `next_offset`: server tự quyết độ dài trang (bảng lá khoảng 120 cột thì mỗi trang chỉ 65 dòng, đo ngày 18/12/2026). Kiểm mọi trang cùng cột và `next_offset` nối liền.
   - Mỗi kết quả Databuckets chỉ giữ tối đa **1000 dòng** (`rows_available`, `backend_preview_truncated`). Bảng lá Slice Master khoảng 270 dòng / ngày, nên khoảng dài bị cắt. Khi bị cắt, app chia khoảng ngày theo ngày cài (ước lượng số ngày vừa 80% giới hạn, chạy 3 đoạn cùng lúc, đoạn nào vẫn bị cắt thì chia đôi tiếp) rồi ghép lại. Đúng số vì mỗi dòng lá chỉ phụ thuộc ngày cài của nó và mỗi đoạn vẫn lấy doanh thu tới 31 ngày sau `to` của đoạn. Một ngày đã quá giới hạn thì báo lỗi, không cắt im lặng.
   - Insight gói mọi khoá dòng của khoảng ngày vào một chuỗi `all_keys` ở bước "key union"; Lua của Databuckets giới hạn một giá trị 256 KB (khoảng 5 ngày Slice Master). Quá giới hạn thì kết quả không có cột nào. Vì vậy khoảng dài hơn 4 ngày được chia sẵn thành các đoạn 4 ngày; đoạn nào vẫn không có bảng thì chia đôi tiếp.
   - Bước khoá rỗng làm mất `all_keys` (OPEN-QUESTIONS #30): khi bảng không có cột, app đọc số dòng từng bước trong metadata, bỏ khỏi bước "key union" các khoá của bước 0 dòng (bước rỗng không góp khoá nào) và chạy lại một lần (`empty-key-steps.ts`). Nếu chính bước cost mà "key union" đọc bị rỗng (ngày có install nhưng cost chưa về), app cho bước đó đọc bước khoá đầu tiên còn dòng. Insight trên Databuckets không đổi.
   - Không bao giờ coi im lặng là ngày trống: chỉ khi **mọi** bước nguồn của "key union" đều 0 dòng thì khoảng ngày mới là 0 dòng (và chỉ tốn một query). Một ngày có dòng trên Databuckets mà vẫn không ra bảng thì báo lỗi.
   - Giới hạn tải: tối đa 3 query chạy cùng lúc cho cả server; một lần tải không chạy quá `24 + 3 × số ngày` query; một đoạn lỗi thì các đoạn chưa chạy không chạy nữa. Các đoạn ghép lại phải không trùng khoá dòng (trùng thì báo lỗi, không cộng hai lần). Kết quả có cờ `backend_preview_truncated` luôn được coi là bị cắt.
   - Chạy thật ngày 22/12/2026: 22/11–22/12 ra 5.124 dòng bằng 17 query trong khoảng 3 phút; ngày 17/12 (cost chưa về) ra 212 dòng, 148 install. Chạy ngày 18/12: các dòng 01–02/12 khớp từng ô giữa lần chạy dài và lần chạy riêng.
5. Bảng `{columns, rows}` đọc bằng `parseLeafTable`, dùng chung kiểm cột và chuẩn hoá (`toLeafRow`) với file CSV xuất tay Phase 1. Nhờ vậy tên cột, golden test và mọi phần tính số dùng chung.
6. 429: chờ `Retry-After` rồi thử lại một lần nếu ≤ 20 giây; lâu hơn thì trả 429 cho trình duyệt với câu "Databuckets is busy, try again in N s". Token sai (401/403) báo "Databuckets MCP refused the token".

Trình duyệt (`ApiSource`, bật khi server có `DATABUCKETS_MCP_URL`):
- Mở trang thì tải một lần **31 ngày gần nhất** (tới hôm nay, UTC) để có khoảng ngày cho Date Range, giá trị cho "Enter filters" và trạng thái campaign. Mọi Run Report trong 31 ngày đó cắt từ dữ liệu đã tải, không gọi lại Databuckets. Đúng số vì cohort của một ngày chỉ phụ thuộc ngày cài của nó, và query luôn lấy doanh thu tới 31 ngày sau `to`.
- Khoảng ngày bắt đầu trước cửa sổ (vd link chia sẻ cũ) thì gọi `/api/report` đúng khoảng đó.
- Chưa cấu hình MCP: app vẫn đọc CSV trong `data/` như Phase 1. "Load CSV" dùng được ở cả hai chế độ.

Khác giao diện Databuckets ở một điểm: Databuckets dựng bảng nhiều cấp (Nested) bằng cách chạy thêm một query cho mỗi cấp cha. Campaign Center chỉ chạy **một** query ở mức lá rồi tự gộp trên trình duyệt, nên mở nhóm, đổi Row Groups, Total, mini chart không phải gọi lại.

Token (mỗi người một token, `src/server/auth/mcp-token*.ts`):
- Server chỉ giữ địa chỉ MCP (`DATABUCKETS_MCP_URL`). Không còn token chung của app.
- Mỗi người xem nhập **token MCP của mình** một lần ở trang `/token` (menu tài khoản → "MCP token"). Server gọi Databuckets để kiểm token (mở một phiên MCP), đúng thì lưu vào cookie `ua_mcp`: HttpOnly, SameSite=Lax, 180 ngày, mã hoá AES-256-GCM bằng khoá rút từ `AUTH_SECRET`, gắn với email người lưu nên cookie của người này không mở được trong phiên của người khác. Token không bao giờ trả lại trình duyệt ở dạng đọc được và không ghi log.
- `/api/report` đọc token từ cookie của chính request. Chưa có token dùng được thì trả **428**; trình duyệt mở trang `/token?next=<trang đang xem>` rồi quay lại sau khi lưu.
- `POST /api/mcp-token` (lưu) và `DELETE /api/mcp-token` (xoá) chỉ nhận request từ chính trang của app, cần đăng nhập, 10 lần lưu / 15 phút mỗi tài khoản.
- Mỗi token chỉ thấy organization của nó. Người xem game ở organization khác cần token của organization đó (OPEN-QUESTIONS #27).
- App chỉ gọi hai tool đọc `run_query` và `fetch_results`; tool khác bị chặn ngay trong client dù token có quyền ghi.
- `AUTH_SECRET` bắt buộc cả khi `AUTH_DISABLED=1` (để mã hoá cookie token). Đổi `AUTH_SECRET` thì mọi người phải nhập lại token.

### Đăng nhập và quyền (`src/server/auth/`, `src/proxy.ts`)
- Mọi trang, API và file `/data/*.csv` đều cần đăng nhập. Chưa đăng nhập: mở trang thì chuyển sang `/login?next=...`, gọi API thì nhận 401. `/api/report` kiểm phiên lần nữa ngay trong route.
- Hai cách đăng nhập: email + mật khẩu (`AUTH_USERS=email=chuỗi-băm`, băm scrypt, tạo bằng `npm run auth:hash -- email`), hoặc Google Workspace (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_PUBLIC_URL`; OpenID Connect + PKCE, chỉ xin `openid email`; `AUTH_GOOGLE_DOMAIN` giới hạn tên miền). Tài khoản chỉ dùng Google ghi `email=google`. Google chỉ xác nhận email; ai được vào vẫn do `AUTH_USERS` quyết định.
- Phiên là cookie `ua_session` (HttpOnly, SameSite=Lax, Secure, ký HMAC bằng `AUTH_SECRET`, mặc định 12 giờ). Xoá một email khỏi `AUTH_USERS` thì phiên cũ của email đó mất hiệu lực.
- Quyền theo game: `AUTH_GAMES=email=slicemaster|lastcombat` (`*` là mọi game). Không đặt thì ai đăng nhập cũng xem mọi game; đã đặt thì email không có trong danh sách không xem được game nào. Kiểm ở 3 chỗ: proxy đưa trang của game không được xem về trang chủ, trang chủ chỉ hiện game được xem, `/api/report` trả 404 như game không tồn tại.
- Giới hạn tần suất: đăng nhập sai 10 lần / 15 phút theo email và theo địa chỉ; `/api/report` 60 lần / 5 phút mỗi tài khoản. Sau reverse proxy thì đặt `TRUSTED_PROXY_HOPS`.
- Cấu hình thiếu hoặc sai: app chặn mọi thứ (503), không bao giờ mở toang. `AUTH_DISABLED=1` tắt đăng nhập, chỉ dùng cho test, chạy local, hoặc khi đã có lớp đăng nhập khác đứng trước.

### Cache (bắt buộc)
- `CachedSource` bọc ngoài nguồn MCP: cùng game + khoảng ngày + bộ lọc trong 10 phút trả lại một kết quả; request trùng đang chạy dùng chung một lần gọi; lỗi không cache; giữ tối đa 50 mục, bỏ mục cũ nhất.
- Trình duyệt tải sẵn 31 ngày rồi cắt tại chỗ, nên Run Report, mở nhóm, đổi Row Groups không gọi lại Databuckets. Cửa sổ đã tải dùng lại tối đa 10 phút; sang ngày UTC mới thì tải cửa sổ mới.
- Mỗi lần chạy báo cáo, dòng của kỳ, ngày dữ liệu cuối và trạng thái campaign (Running / Not running) được đọc cùng một lúc từ cùng một bản dữ liệu. Khi cửa sổ ở trình duyệt tự đổi (quá 10 phút hoặc sang ngày UTC mới), báo cáo mới dùng bản mới cho cả ba, và form (giới hạn ngày, danh sách giá trị lọc) theo bản đó; không cần bấm Refresh.
- **Refresh** (và Run Report với đúng truy vấn đang hiện) bỏ cửa sổ đã tải ở trình duyệt và hỏi lại server cho cả dữ liệu game lẫn báo cáo; lỗi của lần tải trước không giữ lại. Server vẫn trả kết quả đã cache nếu chưa quá 10 phút, nên số mới từ Databuckets xuất hiện chậm nhất sau 10 phút.
- Mỗi token có nguồn và cache riêng (khoá là sha256 của token, giữ tối đa 50 token, bỏ token lâu không dùng nhất): không ai nhận số mà token của mình không lấy. Người dùng chung một token thì dùng chung cache.
- Cache hiện nằm trong bộ nhớ của một tiến trình server: khởi động lại là mất. Cần cache dùng chung giữa nhiều máy chủ hay giữ lâu hơn (vd ngày cũ hầu như không đổi) thì quyết định khi deploy.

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
