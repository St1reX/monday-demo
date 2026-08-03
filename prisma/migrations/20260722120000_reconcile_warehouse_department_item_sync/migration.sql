DO $$
DECLARE
    in_production_status_id INTEGER;
    production_ready_status_id INTEGER;
    matched_warehouse_item_id INTEGER;
    current_sort_order INTEGER;
    source_warehouse_item_id INTEGER;
    missing_item RECORD;
BEGIN
    SELECT "id"
    INTO in_production_status_id
    FROM "workflow_statuses"
    WHERE "scope" = 'warehouse_item'
      AND "code" = 'IN_PRODUCTION'
    LIMIT 1;

    SELECT "id"
    INTO production_ready_status_id
    FROM "workflow_statuses"
    WHERE "scope" = 'warehouse_item'
      AND "code" = 'PRODUCTION_READY'
    LIMIT 1;

    IF in_production_status_id IS NULL OR production_ready_status_id IS NULL THEN
        RAISE EXCEPTION 'Missing warehouse item statuses required for reconciliation';
    END IF;

    FOR missing_item IN
        SELECT
            order_items."id" AS order_item_id,
            orders_rel."source_warehouse_order_id" AS warehouse_order_id,
            departments."slug" AS department_slug,
            order_items."product_id",
            COALESCE(order_items."quantity", 0) AS quantity,
            order_item_statuses."code" AS department_item_status_code,
            COALESCE(order_item_statuses."is_terminal", false) AS department_item_is_terminal
        FROM "order_items" order_items
        JOIN "orders_rel" orders_rel
          ON orders_rel."id" = order_items."order_id"
        JOIN "departments" departments
          ON departments."id" = orders_rel."department_id"
        LEFT JOIN "workflow_statuses" order_item_statuses
          ON order_item_statuses."id" = order_items."status_id"
        WHERE orders_rel."source_warehouse_order_id" IS NOT NULL
          AND order_items."source_warehouse_order_item_id" IS NULL
        ORDER BY orders_rel."source_warehouse_order_id", orders_rel."id", order_items."sort_order", order_items."id"
    LOOP
        SELECT warehouse_items."id"
        INTO matched_warehouse_item_id
        FROM "warehouse_order_items" warehouse_items
        JOIN "workflow_statuses" warehouse_item_statuses
          ON warehouse_item_statuses."id" = warehouse_items."status_id"
        WHERE warehouse_items."warehouse_order_id" = missing_item.warehouse_order_id
          AND warehouse_items."product_id" = missing_item.product_id
          AND COALESCE(warehouse_items."quantity", 0) = missing_item.quantity
          AND warehouse_item_statuses."scope" = 'warehouse_item'
          AND warehouse_item_statuses."code" IN ('IN_PRODUCTION', 'PRODUCTION_READY')
          AND NOT EXISTS (
              SELECT 1
              FROM "order_items" linked_items
              WHERE linked_items."source_warehouse_order_item_id" = warehouse_items."id"
          )
        ORDER BY warehouse_items."sort_order" ASC NULLS LAST, warehouse_items."id" ASC
        LIMIT 1;

        IF matched_warehouse_item_id IS NOT NULL THEN
            source_warehouse_item_id := matched_warehouse_item_id;
        ELSE
            SELECT COALESCE(MAX("sort_order"), -1) + 1
            INTO current_sort_order
            FROM "warehouse_order_items"
            WHERE "warehouse_order_id" = missing_item.warehouse_order_id;

            INSERT INTO "warehouse_order_items" (
                "warehouse_order_id",
                "product_id",
                "status_id",
                "quantity",
                "sort_order",
                "created_at",
                "updated_at"
            )
            VALUES (
                missing_item.warehouse_order_id,
                missing_item.product_id,
                in_production_status_id,
                missing_item.quantity,
                current_sort_order,
                NOW(),
                NOW()
            )
            RETURNING "id" INTO source_warehouse_item_id;
        END IF;

        UPDATE "order_items"
        SET "source_warehouse_order_item_id" = source_warehouse_item_id,
            "updated_at" = NOW()
        WHERE "id" = missing_item.order_item_id;
    END LOOP;

    UPDATE "warehouse_order_items" warehouse_items
    SET "status_id" = CASE
            WHEN COALESCE(order_item_statuses."is_terminal", false)
              OR order_item_statuses."code" = CASE
                  WHEN departments."slug" IN ('blotniki', 'ss') THEN 'PACKED'
                  ELSE 'DONE'
              END
            THEN production_ready_status_id
            ELSE in_production_status_id
        END,
        "updated_at" = NOW()
    FROM "order_items" order_items
    JOIN "orders_rel" orders_rel
      ON orders_rel."id" = order_items."order_id"
    JOIN "departments" departments
      ON departments."id" = orders_rel."department_id"
    LEFT JOIN "workflow_statuses" order_item_statuses
      ON order_item_statuses."id" = order_items."status_id"
    CROSS JOIN "workflow_statuses" warehouse_item_statuses
    WHERE order_items."source_warehouse_order_item_id" = warehouse_items."id"
      AND warehouse_item_statuses."id" = warehouse_items."status_id"
      AND orders_rel."source_warehouse_order_id" IS NOT NULL
      AND warehouse_item_statuses."scope" = 'warehouse_item'
      AND warehouse_item_statuses."code" IN ('IN_PRODUCTION', 'PRODUCTION_READY')
      AND warehouse_items."status_id" <> CASE
            WHEN COALESCE(order_item_statuses."is_terminal", false)
              OR order_item_statuses."code" = CASE
                  WHEN departments."slug" IN ('blotniki', 'ss') THEN 'PACKED'
                  ELSE 'DONE'
              END
            THEN production_ready_status_id
            ELSE in_production_status_id
        END;
END $$;
