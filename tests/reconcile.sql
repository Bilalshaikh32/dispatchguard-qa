-- Independent accounting oracle: read persisted rows, never application DTO totals.
-- Conservation: capacity = available + held + dispatched. Cancelled units are not counted.
WITH allocation AS (
    SELECT sku,
           SUM(CASE WHEN state IN ('RESERVED', 'PACKED') THEN quantity ELSE 0 END) AS held,
           SUM(CASE WHEN state = 'DISPATCHED' THEN quantity ELSE 0 END) AS dispatched
    FROM orders
    GROUP BY sku
)
SELECT inventory.sku, inventory.capacity, inventory.available,
       COALESCE(allocation.held, 0) AS held,
       COALESCE(allocation.dispatched, 0) AS dispatched,
       inventory.capacity - inventory.available - COALESCE(allocation.held, 0)
           - COALESCE(allocation.dispatched, 0) AS discrepancy,
       (SELECT COUNT(*) FROM orders) AS order_count,
       (SELECT COUNT(*) FROM order_event) AS event_count
FROM inventory
LEFT JOIN allocation ON allocation.sku = inventory.sku
ORDER BY inventory.sku;
