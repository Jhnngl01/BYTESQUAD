BEGIN;

INSERT INTO customer (custno, custname, address, payterm) VALUES
    ('C9001', 'Metro Builders Inc', '120 Quezon Ave, Quezon City', '30D'),
    ('C9002', 'Northside Hardware', '45 Aurora Blvd, San Juan', 'COD'),
    ('C9003', 'Prime Depot Corp', '88 EDSA, Mandaluyong', '45D')
ON CONFLICT (custno) DO NOTHING;

INSERT INTO product (prodCode, description, unit) VALUES
    ('P9001', 'Heavy Duty Claw Hammer', 'pc'),
    ('P9002', 'PVC Electrical Conduit Pipe', 'mtr'),
    ('P9003', 'Industrial Wood Glue 1L', 'ltr')
ON CONFLICT (prodCode) DO NOTHING;

INSERT INTO priceHist (effDate, prodCode, unitPrice) VALUES
    ('2026-10-01', 'P9001', 350.00),
    ('2026-11-01', 'P9001', 375.00),
    ('2026-10-01', 'P9002', 95.50),
    ('2026-11-01', 'P9002', 102.00),
    ('2026-10-01', 'P9003', 240.00)
ON CONFLICT (effDate, prodCode) DO NOTHING;

COMMIT;
