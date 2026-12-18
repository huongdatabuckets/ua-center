# Campaign Center · Câu hỏi còn mở

Claude Code: gặp điều gì spec chưa nói rõ thì ghi thêm vào đây, làm theo mặc định đã ghi, không tự bịa.

| # | Câu hỏi | Mặc định đang làm | Ai quyết |
|---|---|---|---|
| 1 | License AG Grid Enterprise: mua (để giống hệt nhanh) hay tự viết nhóm dòng trên bản Community? | Dùng Enterprise ở chế độ dùng thử khi phát triển, code bảng gói riêng trong `report-grid/` | User |
| 2 | API Databuckets (Phase 2): đã biết endpoint và luồng (`DATA.md`). Còn chờ: dùng token gì cho server (đăng nhập bằng tài khoản Databuckets hay token dịch vụ / MCP token), giới hạn số dòng và thời gian chạy, CORS | Phase 1 đọc CSV tải từ nút Download CSV; code sẵn interface `DataSource` để thay | Team Databuckets |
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
| 16 | Biến Network / Campaign / Country của insight nhận nhiều giá trị theo định dạng nào (Phase 2)? | `LoadParams` nhận mảng; CSV lọc tại chỗ; `bindVariables` để chỗ đổi định dạng khi team Databuckets xác nhận | Team Databuckets |
| 17 | Dòng lá có cost nhưng `cohort_age` trống (insight lấy Min `coh_age`, dòng không có cohort thì rỗng): đếm vào mẫu số mốc Dn thế nào? | `toLeafRow` giữ `null`; bước 3 tính tuổi từ `date` so với ngày dữ liệu cuối cho dòng này. Kiểm lại khi có CSV thật | User |
| 18 | Cột định dạng 2 số lẻ (IPM, IPDAU, Sessions, Play Time) và phần trăm: Cost Center luôn hiện 2 số lẻ (`12.30`) hay tối đa 2 (`12.3`)? Ảnh có `100%` nên đang theo "tối đa 2" | Tối đa 2 số lẻ, bỏ số 0 cuối | So ảnh |
| 19 | Lọc metric áp trước hay sau lọc trạng thái campaign (toolbar)? | Sau: lọc dimension → trạng thái → metric, nên "Running" + "Cost ≥ 100" giữ network có tổng Cost của các campaign đang chạy ≥ 100 | User |
| 20 | Link chia sẻ khi dữ liệu nạp bằng "Load CSV" (chỉ trong phiên) | Người mở link chỉ thấy số nếu có cùng CSV trong `data/`; Phase 2 hết vấn đề khi đọc Databuckets live | User |
| 21 | Ảnh `02` nhóm Date › Network › Campaign › Country mà View vẫn sáng "Default". Khi Row Groups được đổi tay, View của Cost Center giữ mục cũ hay bỏ chọn? | Bỏ chọn (không mục nào sáng), URL ghi `groupBy=…`; bấm Default / Country thì về nhóm có sẵn | So ảnh |
| 22 | Cách tô ô ở dark mode (ảnh `17`): màu thanh và cách pha heatmap với nền tối | Thanh `#1f3a56`; heatmap pha với nền của theme. Chỉnh khi có ảnh rõ hơn | So ảnh |
| 23 | Cột nhóm trong file Export CSV của Cost Center ghi gì (chỉ tên cấp đó, hay đường dẫn từ cấp trên)? Chưa có file mẫu | Đường dẫn "applovin -> AL_US -> 2026-12-17" (kiểu mặc định của AG Grid), giá trị thô của chiều (mã network, mã nước, ngày `yyyy-mm-dd`) | User |
| 24 | `/api/report` (Phase 2) chưa có đăng nhập, giới hạn tần suất hay cache: ai gọi được host là chạy insight bằng token của server | Đang trả 501 nên chưa ảnh hưởng. Trước khi bật Phase 2: đặt app sau SSO / VPN hoặc thêm kiểm tra đăng nhập, giới hạn theo IP, cache ngắn theo game + khoảng ngày | User / team hạ tầng |
| 25 | CSV snapshot được chép vào `public/data/` nên bất kỳ ai vào được host đều tải được (spend, doanh thu theo campaign) | Chấp nhận nếu app chỉ chạy máy nội bộ / sau VPN; nếu deploy dùng chung thì chuyển sang route handler có đăng nhập | User |
