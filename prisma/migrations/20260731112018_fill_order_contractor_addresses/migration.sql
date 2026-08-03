-- This is an empty migration.

UPDATE "order_contractors" AS contractor
SET
    "street" = address_data.street,
    "building_number" = address_data.building_number,
    "postal_code" = address_data.postal_code,
    "city" = address_data.city,
    "country" = address_data.country,
    "updated_at" = CURRENT_TIMESTAMP
FROM (
    VALUES
        (1, 'Polna', '6', '05-552', 'WOLKA KOSOWSKA', 'PL'),
        (2, 'Swobodnia', '35', '05-180', 'POMIECHOWEK', 'PL'),
        (5, 'Szczytnicka', '64', '59-220', 'LEGNICA', 'PL'),
        (6, 'VEIVERIU G.', '47A', '46281', 'Kowno', 'LT'),
        (7, 'Krasne', '9', '36-007', 'KRASNE', 'PL'),
        (10, 'CROSSWAYS, HONEYBOROUGH, MILFORD HAVEN', NULL, 'SA73 1QY', 'Pembrokeshire', 'GB'),
        (11, 'RUMAKOWA', '4', '65-544', 'ZIELONA GÓRA', 'PL'),
        (12, 'Podnikatelská', '549', '19011', 'Prague 9', 'CZ'),
        (15, 'Brzozoskalska, Adamów-Wieś', '29', '96-325', 'RADZIEJOWICE', 'PL'),
        (81, 'Odlewników, Panattoni Park 2', '11A', '66-400', 'GORZOW WIELKOPOLSKI', 'PL')
) AS address_data(
    contractor_id,
    street,
    building_number,
    postal_code,
    city,
    country
)
WHERE contractor."id" = address_data.contractor_id;