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
