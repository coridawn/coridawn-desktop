-- Phase 5: Sales Order Cycle (Quotations, Sales Orders, Approvals, Reservations, Delivery Notes, Document Links)

CREATE TABLE IF NOT EXISTS sales_quotation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  quotation_number text NOT NULL,
  customer_account_id uuid NOT NULL REFERENCES account(id),
  quote_date date NOT NULL,
  valid_until date NOT NULL,
  version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft',
  place_of_supply text,
  notes text,
  total_amount numeric(18, 2) NOT NULL DEFAULT 0.00,
  converted_order_id uuid,
  created_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_quotation_company_status
  ON sales_quotation (company_id, status);

CREATE TABLE IF NOT EXISTS sales_quotation_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  quotation_id uuid NOT NULL REFERENCES sales_quotation(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  stock_item_id uuid NOT NULL REFERENCES stock_item(id),
  description text,
  hsn_code text,
  quantity numeric(18, 4) NOT NULL,
  unit_name text,
  rate numeric(18, 2) NOT NULL,
  discount_pct numeric(5, 2) NOT NULL DEFAULT 0.00,
  gst_rate numeric(5, 2) NOT NULL DEFAULT 0.00,
  line_total numeric(18, 2) NOT NULL,
  godown_id uuid REFERENCES godown(id)
);

CREATE INDEX IF NOT EXISTS idx_sales_quotation_line_qid
  ON sales_quotation_line (quotation_id, line_no);

CREATE TABLE IF NOT EXISTS sales_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  customer_account_id uuid NOT NULL REFERENCES account(id),
  quotation_id uuid REFERENCES sales_quotation(id) ON DELETE SET NULL,
  order_date date NOT NULL,
  customer_po_ref text,
  expected_delivery_date date,
  payment_terms text,
  credit_days integer,
  billing_address text,
  shipping_address text,
  place_of_supply text,
  salesperson text,
  delivery_godown_id uuid REFERENCES godown(id),
  profit_centre_id uuid,
  cost_centre_id uuid,
  status text NOT NULL DEFAULT 'draft',
  approval_required boolean NOT NULL DEFAULT false,
  current_approval_step integer NOT NULL DEFAULT 0,
  cancel_reason text,
  total_amount numeric(18, 2) NOT NULL DEFAULT 0.00,
  notes text,
  created_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_order_company_status
  ON sales_order (company_id, status);

CREATE INDEX IF NOT EXISTS idx_sales_order_customer
  ON sales_order (company_id, customer_account_id);

CREATE TABLE IF NOT EXISTS sales_order_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES sales_order(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  stock_item_id uuid NOT NULL REFERENCES stock_item(id),
  description text,
  hsn_code text,
  ordered_qty numeric(18, 4) NOT NULL,
  delivered_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  invoiced_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  returned_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  reserved_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  unit_name text,
  rate numeric(18, 2) NOT NULL,
  discount_pct numeric(5, 2) NOT NULL DEFAULT 0.00,
  gst_rate numeric(5, 2) NOT NULL DEFAULT 0.00,
  line_total numeric(18, 2) NOT NULL,
  delivery_date date,
  godown_id uuid REFERENCES godown(id),
  profit_centre_id uuid,
  cost_centre_id uuid
);

CREATE INDEX IF NOT EXISTS idx_sales_order_line_oid
  ON sales_order_line (order_id, line_no);

CREATE TABLE IF NOT EXISTS sales_order_approval (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES sales_order(id) ON DELETE CASCADE,
  step_no integer NOT NULL,
  approver_role text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  acted_by text,
  acted_at timestamp,
  remarks text
);

CREATE INDEX IF NOT EXISTS idx_sales_order_approval_oid
  ON sales_order_approval (order_id, step_no);

CREATE TABLE IF NOT EXISTS stock_reservation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  sales_order_id uuid NOT NULL REFERENCES sales_order(id) ON DELETE CASCADE,
  sales_order_line_id uuid NOT NULL REFERENCES sales_order_line(id) ON DELETE CASCADE,
  stock_item_id uuid NOT NULL REFERENCES stock_item(id),
  godown_id uuid REFERENCES godown(id),
  reserved_qty numeric(18, 4) NOT NULL,
  released_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_reservation_item_godown
  ON stock_reservation (company_id, stock_item_id, godown_id, status);

CREATE TABLE IF NOT EXISTS delivery_note (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  delivery_number text NOT NULL,
  customer_account_id uuid NOT NULL REFERENCES account(id),
  delivery_date date NOT NULL,
  godown_id uuid REFERENCES godown(id),
  transporter_name text,
  vehicle_no text,
  eway_bill_no text,
  status text NOT NULL DEFAULT 'posted',
  voucher_id uuid REFERENCES voucher(id) ON DELETE SET NULL,
  notes text,
  created_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_note_company
  ON delivery_note (company_id, delivery_date);

CREATE TABLE IF NOT EXISTS delivery_note_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  delivery_note_id uuid NOT NULL REFERENCES delivery_note(id) ON DELETE CASCADE,
  sales_order_id uuid REFERENCES sales_order(id),
  sales_order_line_id uuid REFERENCES sales_order_line(id),
  stock_item_id uuid NOT NULL REFERENCES stock_item(id),
  godown_id uuid REFERENCES godown(id),
  quantity numeric(18, 4) NOT NULL,
  invoiced_qty numeric(18, 4) NOT NULL DEFAULT 0.0000,
  rate numeric(18, 2) NOT NULL,
  batch_name text,
  serial_number text
);

CREATE INDEX IF NOT EXISTS idx_delivery_note_line_dnid
  ON delivery_note_line (delivery_note_id);

CREATE TABLE IF NOT EXISTS document_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  source_line_id uuid,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  target_line_id uuid,
  quantity numeric(18, 4),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_links_source
  ON document_links (company_id, source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_document_links_target
  ON document_links (company_id, target_type, target_id);

-- RLS & app role permissions
DO $$
DECLARE
  tbl text;
  app_role text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sales_quotation',
    'sales_quotation_line',
    'sales_order',
    'sales_order_line',
    'sales_order_approval',
    'stock_reservation',
    'delivery_note',
    'delivery_note_line',
    'document_links'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sales_quotation, sales_quotation_line, sales_order, sales_order_line, sales_order_approval, stock_reservation, delivery_note, delivery_note_line, document_links TO %I',
        app_role
      );
    END IF;
  END LOOP;
END $$;
