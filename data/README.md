# Dữ liệu Phase 1

Đặt ở đây các file CSV xuất từ insight "ROAS by campaign · cohort (L2)" của từng game, rồi khai báo trong `games.json`. Định dạng cột: `docs/DATA.md`.

## Cách xuất CSV (trên Databuckets)
1. Chờ game chạy bù dữ liệu xong (Slice Master: dự kiến tối 18/12/2026).
2. Mở insight của game (Slice Master: https://app.databuckets.com/insight/81523), đặt `Install Range` = ngày đầu → ngày cuối (vd 20261129 → 20261217), `Store fee %` = 0, các ô Network / Campaign / Country để trống. Run.
3. Tải CSV bảng kết quả, lưu thành `<game>_<từ ngày>_<tới ngày>.csv` trong thư mục này, vd `slicemaster_20261129_20261217.csv`.
4. Thêm game khác: làm tương tự với insight của game đó (Swarm 80803; Last Combat 81503 chỉ sau khi sửa lỗi cost) rồi thêm một dòng vào `games.json`.

Chưa có file nào: cần xuất `slicemaster_20261129_20261217.csv` sau khi Slice Master chạy bù xong.
