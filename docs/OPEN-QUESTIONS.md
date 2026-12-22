# Campaign Center · Câu hỏi còn mở

Claude Code: gặp điều gì spec chưa nói rõ thì ghi thêm vào đây, làm theo mặc định đã ghi, không tự bịa.

| # | Câu hỏi | Mặc định đang làm | Ai quyết |
|---|---|---|---|
| 1 | License AG Grid Enterprise: mua (để giống hệt nhanh) hay tự viết nhóm dòng trên bản Community? | Dùng Enterprise ở chế độ dùng thử khi phát triển, code bảng gói riêng trong `report-grid/` | User |
| 2 | Lấy số Databuckets (Phase 2): dùng đường nào, giới hạn số dòng / thời gian chạy | **Đã chốt:** MCP của Databuckets (`run_query` → `fetch_results`) với token MCP theo org, xem `DATA.md` Phase 2. Còn chờ: giới hạn tần suất của org, thời gian chạy tối đa với query mức lá | Team Databuckets |
| 3 | Trạng thái campaign (Running / Not running / Unknown) lấy từ đâu? | Suy từ cost ngày cuối (`DATA.md`) | User |
| 4 | Chấm đỏ cạnh campaign trên Cost Center là cảnh báo (vd "Cost decreases more than 30%") hay trạng thái? | Phase 1: chấm xanh / xám theo trạng thái suy ra; đỏ để dành cho cảnh báo | User |
| 5 | DAU ở dòng gộp nhiều ngày: trung bình / ngày hay tổng user-ngày? | Trung bình / ngày (Σdau / số ngày); RPDAU, IPDAU dùng tổng user-ngày | User |
| 6 | Hue heatmap cho Play Time, Sessions, CTR, CTI, eCPC, Paid Rate, ARPPU, IAP RPDAU (lúc đo Cost Center không có số) | Tạm 210; đo lại khi có app có số | Claude Code đo lại nếu được cấp quyền xem Cost Center |
| 7 | Ngưỡng chuyển chữ trắng trên ô heatmap | p ≥ 65% | So ảnh |
| 8 | Lọc metric ở form áp ở cấp nào | Cấp cao nhất của cách nhóm hiện tại | User |
| 9 | Icon network: dùng gói icon thương hiệu (simple-icons) hay vòng tròn chữ cái? | Vòng tròn chữ cái, màu cố định theo network | User |
| 10 | Ảnh `02/04/06/07/08/21` nhóm Date › Network › Campaign › Country (người chụp tự đổi), ảnh `18/19` khớp View Default của SPEC | View Default theo SPEC; khi so ảnh `02` thì đặt Row Groups giống ảnh | So ảnh |
| 11 | Header Cost Center hiện "Cost **2**": cột nhóm giữ thứ tự sắp xếp số 1 | Chỉ sắp Cost giảm dần; ngày giữ mới nhất trên cùng bằng `postSortRows`; số thứ tự chỉ hiện khi người dùng sắp nhiều cột | So ảnh |
| 12 | `days` để tính DAU = số ngày có dòng trong nhóm hay số ngày của Date Range? | Số ngày khác nhau có dòng trong nhóm | User |
| 13 | Trạng thái campaign xét "ngày cuối" của dữ liệu đã nạp hay ngày cuối Date Range? | Ngày cuối của dữ liệu đã nạp | User |
| 14 | Nút "Nạp CSV" (`DATA.md`) chưa có chỗ trong SPEC | Đặt trên trang All Apps | User |
| 15 | Dòng Date trên Cost Center có icon xanh (log hoạt động ngày đó) | Phase 1 bỏ | User |
| 16 | Biến Network / Campaign / Country của insight nhận nhiều giá trị theo định dạng nào (Phase 2)? | **Đã rõ một phần:** `MultipleStrings` nhận mảng `string_values`. Còn chờ xác nhận mảng rỗng = tất cả (insight đang lưu `[]`) | Team Databuckets |
| 17 | Dòng lá có cost nhưng `cohort_age` trống (insight lấy Min `coh_age`, dòng không có cohort thì rỗng): đếm vào mẫu số mốc Dn thế nào? | `toLeafRow` giữ `null`; bước 3 tính tuổi từ `date` so với ngày dữ liệu cuối cho dòng này. Kiểm lại khi có CSV thật | User |
| 18 | Cột định dạng 2 số lẻ (IPM, IPDAU, Sessions, Play Time) và phần trăm: Cost Center luôn hiện 2 số lẻ (`12.30`) hay tối đa 2 (`12.3`)? Ảnh có `100%` nên đang theo "tối đa 2" | Tối đa 2 số lẻ, bỏ số 0 cuối | So ảnh |
| 19 | Lọc metric áp trước hay sau lọc trạng thái campaign (toolbar)? | Sau: lọc dimension → trạng thái → metric, nên "Running" + "Cost ≥ 100" giữ network có tổng Cost của các campaign đang chạy ≥ 100 | User |
| 20 | Link chia sẻ khi dữ liệu nạp bằng "Load CSV" (chỉ trong phiên) | Người mở link chỉ thấy số nếu có cùng CSV trong `data/`; Phase 2 hết vấn đề khi đọc Databuckets live | User |
| 21 | Ảnh `02` nhóm Date › Network › Campaign › Country mà View vẫn sáng "Default". Khi Row Groups được đổi tay, View của Cost Center giữ mục cũ hay bỏ chọn? | Bỏ chọn (không mục nào sáng), URL ghi `groupBy=…`; bấm Default / Country thì về nhóm có sẵn | So ảnh |
| 22 | Cách tô ô ở dark mode (ảnh `17`): màu thanh và cách pha heatmap với nền tối | Thanh `#1f3a56`; heatmap pha với nền của theme. Chỉnh khi có ảnh rõ hơn | So ảnh |
| 23 | Cột nhóm trong file Export CSV của Cost Center ghi gì (chỉ tên cấp đó, hay đường dẫn từ cấp trên)? Chưa có file mẫu | Đường dẫn "applovin -> AL_US -> 2026-12-17" (kiểu mặc định của AG Grid), giá trị thô của chiều (mã network, mã nước, ngày `yyyy-mm-dd`) | User |
| 24 | `/api/report` (Phase 2): ai được gọi | **Đã làm:** cần đăng nhập, quyền theo game, 60 lần / 5 phút mỗi tài khoản, chặn request do trang web khác khởi phát, giới hạn số query mỗi lần tải (`DATA.md` "Đăng nhập và quyền", "Phase 2"). Còn lại: cache trong bộ nhớ một tiến trình, deploy nhiều máy thì bộ đếm tần suất và cache không dùng chung | Khi deploy |
| 25 | CSV snapshot: ai tải được | **Đã sửa (22/12/2026):** CSV không còn chép vào `public/`. `/data/games.json` và `/data/<file>.csv` là route đọc từ `data/` trên server, cần đăng nhập và chỉ trả game mà tài khoản được xem (`src/lib/data/data-file-api.ts`). Khi deploy phải mang theo thư mục `data/` cạnh server | Đã xong |
| 26 | Chế độ live chỉ tải sẵn 31 ngày gần nhất: Date Range chọn được trong 31 ngày đó (link cũ hơn vẫn chạy được) | 31 ngày, đủ cho dữ liệu hiện có (AppsFlyer từ 29/11/2026). Tăng khi team cần xem xa hơn, đổi lại query đầu nặng hơn | User |
| 27 | Mỗi token MCP chỉ chạy trong một org. Game nằm ở org khác (Last Combat, Swarm…) dùng token nào? | Mỗi người nhập token của mình (`/token`); một người chỉ giữ một token, nên xem game ở org khác phải đổi token. Cần nhiều org cùng lúc thì thêm token theo `orgId` | User / Team Databuckets |
| 28 | Chưa chạy thử với token thật: biến `TimeRange` (Install Time, Cohort Time) có nhận như lưu trong insight không, bảng `fetch_results` có cùng tên cột với Download CSV trên giao diện không, `run_query` mất bao lâu với query mức lá | Code theo giả định "có"; chạy thử lần đầu khi có token để xác nhận | Chạy thử |
| 29 | Đăng nhập + mỗi người nhập API Token MCP một lần | **Đã làm:** đăng nhập (mật khẩu hoặc Google Workspace), quyền theo game, token MCP theo từng người trong cookie mã hoá (`DATA.md` "Đăng nhập và quyền", "Token"). Chưa chạy thật khâu lưu token đúng và tải báo cáo bằng token đó (cần user tự dán token ở `/token`). Còn chờ user: danh sách tài khoản, OAuth client của Google, tên miền deploy | User |
| 30 | Insight 81523 trả **bảng rỗng** khi một bước khoá (vd bước 23 "cohort · IAP not in cube · keys") không có dòng nào: Databuckets bỏ cột `k5` ở bước 25 "key union", kéo theo bỏ cột `all_keys` (công thức dùng `k5`), bước 26 explode ra 0 dòng. Gặp ở 01–02/12 và 15–16/12/2026; 29/11–02/12 thì chạy được. App chia khoảng ngày (#4 luồng Phase 2) nên càng dễ gặp | **Tạm xử lý trong app:** gặp bảng không cột thì bỏ khoá của bước rỗng khỏi bước 25 và chạy lại một lần (khớp từng ô với lần chạy không gặp lỗi). Từ 22/12: khi chính bước cost (bước 5, nguồn của bước 25) rỗng thì cho bước 25 đọc bước khoá khác; trước đó ngày có install mà chưa có cost bị mất khỏi bảng (17/12/2026). Gốc vẫn cần team Databuckets: giá trị lấy từ bước rỗng nên là nil thay vì bỏ cả cột. Thêm bước gộp (`JoinDistinct`) hay đổi nguồn bước khoá đều không tránh được | User / Team Databuckets |
