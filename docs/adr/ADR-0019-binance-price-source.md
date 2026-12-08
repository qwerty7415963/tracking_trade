# ADR-0019: Dùng Binance làm nguồn giá duy nhất, bỏ Hyperliquid

- **Ngày:** 2026-12-08
- **Trạng thái:** Accepted (thay thế ADR-0018)

## Context

ADR-0018 chọn Hyperliquid public info API làm nguồn giá duy nhất cho paper trading. Vận hành thực tế cần nguồn quote ổn định hơn, phủ đủ các coin đang giao dịch và cùng hệ sinh thái với các sàn phổ biến. Binance public API không cần key, có cả USDT-M futures và spot, độ sâu/độ ổn định cao.

## Decision

- Nguồn giá duy nhất: **Binance public API** (không key).
  - Futures: `GET /fapi/v1/premiumIndex` cho `markPrice`; universe từ `GET /fapi/v1/exchangeInfo` (PERPETUAL, TRADING, quote USDT).
  - Spot: `GET /api/v3/ticker/bookTicker` lấy mid `(bid+ask)/2`; universe từ `GET /api/v3/exchangeInfo` (TRADING, quote USDT).
- Mapping symbol **data-driven**: canonical coin = base asset viết hoa (`BTC`, `ETH`, `PAXG`, `PEPE`). Futures được ưu tiên; coin không có trên futures (ví dụ `PEPE`) dùng spot cùng base để giữ đúng scale giá.
- Bỏ hoàn toàn Hyperliquid khỏi runtime: không còn `HYPERLIQUID_API_URL`, `meta`/`allMids` hay type `Hyperliquid*`.
- `assetSpec` lấy `stepSize` từ filter `LOT_SIZE` và min notional từ `MIN_NOTIONAL`/`NOTIONAL`; MMR vẫn theo bậc notional nội bộ.
- Không fallback sang nguồn khác và **không đoán giá**: thiếu quote → `NO_QUOTE`; universe lỗi khi chưa có cache → lỗi resolve.

## Consequences

- Tích cực: một nguồn giá phổ biến, futures mark price sát perp, spot phủ thêm coin nhỏ; bỏ được adapter Hyperliquid.
- Tiêu cực: coin chỉ có trên Hyperliquid sẽ không resolve được (đưa về review); phụ thuộc khả dụng Binance theo region (đã verify từ VPS).
- Ràng buộc: canonical coin phải giữ tên base để tương thích dữ liệu `virtual_positions.coin` hiện có; đổi nguồn giá làm unrealized PnL nhảy nhẹ so với Hyperliquid.

## Alternatives considered

- Giữ Hyperliquid + Binance fallback: thêm phức tạp failover, trộn mark giữa hai sàn, không cần thiết sau khi chốt Binance.
- Chỉ dùng Binance futures: bỏ sót coin chỉ có spot hoặc lệch scale với các cặp `1000*`.
- WebSocket: chưa cần ở nhịp poll ~5s; REST đủ và ít ràng buộc vận hành.
