-- PolaKain: skema PostgreSQL untuk Supabase.
-- Jalankan sekali di Supabase Dashboard > SQL Editor. Aman dijalankan ulang,
-- tetapi tidak mengubah tabel yang sudah ada.
-- ID bertipe text agar sama dengan ID aplikasi (usr_..., ord_..., dst).

begin;

create table if not exists public.customers (
  id          text primary key,
  code        text,
  name        text not null,
  pic         text,
  phone       text,
  email       text,
  address     text,
  created_at  timestamptz not null default now()
);

create table if not exists public.users (
  id                   text primary key,
  username             text not null unique,
  email                text,
  password             text not null,          -- hash bcrypt, jangan plain text
  name                 text not null,
  role                 text not null check (role in ('SUPER_ADMIN', 'OWNER', 'CUSTOMER')),
  customer_id          text references public.customers (id) on delete set null,
  must_change_password boolean not null default true,
  active               boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.products (
  id             text primary key,
  code           text,
  name           text not null,
  description    text,
  category       text,
  has_size       boolean not null default false,
  price          numeric(14,2) not null default 0,
  wage_per_piece numeric(14,2) not null default 10000,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.product_sizes (
  id         text primary key,
  product_id text not null references public.products (id) on delete cascade,
  size_code  text not null,
  size_name  text not null,
  price      numeric(14,2),
  sort_order integer not null default 0,
  active     boolean not null default true
);

create table if not exists public.orders (
  id               text primary key,
  order_number     text not null unique,
  customer_id      text references public.customers (id),
  customer_name    text,
  customer_phone   text,
  customer_address text,
  status           text not null default 'REQUESTED' check (status in (
                     'REQUESTED', 'CONFIRMED', 'REJECTED', 'PRODUCTION', 'READY',
                     'DELIVERING', 'PARTIALLY_DELIVERED', 'COMPLETED', 'CANCELLED')),
  total_amount     numeric(14,2) not null default 0,
  customer_message text,
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Snapshot: product_id sengaja tanpa foreign key agar histori tetap utuh
-- walaupun produk dihapus permanen.
create table if not exists public.order_items (
  id               text primary key,
  order_id         text not null references public.orders (id) on delete cascade,
  product_id       text,
  product_code     text,
  product_name     text not null,
  size_code        text,
  size_name        text,
  quantity         integer not null check (quantity > 0),
  shipped_quantity integer not null default 0 check (shipped_quantity >= 0),
  unit_price       numeric(14,2) not null default 0,
  total_price      numeric(14,2) not null default 0
);

create table if not exists public.order_status_histories (
  id              text primary key,
  order_id        text not null references public.orders (id) on delete cascade,
  status          text not null,
  notes           text,
  updated_by_name text,
  created_at      timestamptz not null default now()
);

create table if not exists public.deliveries (
  id                    text primary key,
  delivery_number       text unique,
  order_id              text not null references public.orders (id) on delete cascade,
  order_number          text,
  customer_name         text,
  delivery_date         date,
  delivery_method       text,
  recipient_name        text,
  phone                 text,
  address               text,
  pic_name              text,
  status                text not null default 'DELIVERING',
  notes                 text,
  total_shipped_pcs     integer not null default 0,
  total_delivery_amount numeric(14,2) not null default 0,
  items                 jsonb not null default '[]'::jsonb,
  created_at            timestamptz not null default now(),
  delivered_at          timestamptz
);

create table if not exists public.stock_items (
  id            text primary key,
  name          text not null,
  sku           text,
  category      text,
  quantity      numeric(14,2) not null default 0,
  unit          text not null,
  min_stock     numeric(14,2) not null default 0,
  location      text,
  cost_per_unit numeric(14,2) not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id                 text primary key,
  stock_item_id      text not null references public.stock_items (id) on delete cascade,
  stock_item_name    text,
  type               text not null check (type in ('PURCHASE', 'PRODUCTION_USAGE',
                       'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN', 'OTHER')),
  quantity_change    numeric(14,2) not null,
  previous_quantity  numeric(14,2),
  new_quantity       numeric(14,2),
  notes              text,
  reference_order_id text,
  created_by         text,
  created_at         timestamptz not null default now()
);

create table if not exists public.expenses (
  id              text primary key,
  date            date not null default current_date,
  category        text not null,
  title           text not null,
  vendor_or_payee text,
  amount          numeric(14,2) not null,
  notes           text,
  created_at      timestamptz not null default now()
);

create table if not exists public.employees (
  id            text primary key,
  employee_code text,
  name          text not null,
  phone         text,
  position      text,
  salary_type   text not null default 'MONTHLY',
  base_rate     numeric(14,2) not null default 0,
  join_date     date,
  active        boolean not null default true
);

-- employee_id tanpa foreign key: slip gaji adalah snapshot.
create table if not exists public.payrolls (
  id               text primary key,
  employee_id      text,
  employee_name    text not null,
  position         text,
  salary_type      text,
  period           text,
  production_items jsonb not null default '[]'::jsonb,
  total_pieces     integer not null default 0,
  base_salary      numeric(14,2) not null default 0,
  overtime         numeric(14,2) not null default 0,
  bonus            numeric(14,2) not null default 0,
  deduction        numeric(14,2) not null default 0,
  total_salary     numeric(14,2) not null default 0,
  status           text not null default 'CALCULATED',
  payment_date     date,
  notes            text,
  created_at       timestamptz not null default now()
);

-- Produksi: stok potongan dan seragam jadi per produk + ukuran
create table if not exists public.garment_stock (
  id           text primary key,          -- <product_id>__<size_code | ->
  product_id   text not null,
  product_name text not null,
  size_code    text,
  size_name    text,
  cut_qty      integer not null default 0 check (cut_qty >= 0),
  finished_qty integer not null default 0 check (finished_qty >= 0),
  updated_at   timestamptz not null default now()
);

create table if not exists public.garment_movements (
  id              text primary key,
  stock_id        text not null references public.garment_stock (id) on delete cascade,
  type            text not null check (type in ('CUTTING', 'TAKEN', 'SUBMITTED', 'DELIVERY', 'ADJUSTMENT')),
  cut_change      integer not null default 0,
  finished_change integer not null default 0,
  reference       text,
  notes           text,
  created_at      timestamptz not null default now()
);

create table if not exists public.cuttings (
  id              text primary key,
  product_id      text not null,
  product_name    text not null,
  size_code       text,
  size_name       text,
  quantity        integer not null check (quantity > 0),
  stock_item_id   text,
  stock_item_name text,
  material_used   numeric(14,2) not null,
  unit            text,
  notes           text,
  created_at      timestamptz not null default now()
);

create table if not exists public.work_orders (
  id            text primary key,
  number        text not null unique,
  employee_id   text not null,
  employee_name text not null,
  items         jsonb not null default '[]'::jsonb,
  notes         text,
  created_at    timestamptz not null default now()
);

create table if not exists public.work_submissions (
  id                text primary key,
  number            text not null unique,
  work_order_id     text not null references public.work_orders (id),
  work_order_number text,
  employee_id       text not null,
  employee_name     text not null,
  items             jsonb not null default '[]'::jsonb,
  payroll_id        text,
  notes             text,
  created_at        timestamptz not null default now()
);

-- Kasbon pekerja: amount positif = diberikan, negatif = dipotong dari setoran
create table if not exists public.cash_advances (
  id            text primary key,
  employee_id   text not null,
  employee_name text not null,
  amount        numeric(14,2) not null,
  reference     text,
  payroll_id    text,
  created_at    timestamptz not null default now()
);
alter table public.work_orders add column if not exists kasbon numeric(14,2) not null default 0;
alter table public.payrolls add column if not exists kasbon_remaining numeric(14,2);

create index if not exists users_customer_id_idx on public.users (customer_id);
create index if not exists product_sizes_product_id_idx on public.product_sizes (product_id);
create index if not exists orders_customer_id_idx on public.orders (customer_id);
create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_histories_order_id_idx on public.order_status_histories (order_id);
create index if not exists deliveries_order_id_idx on public.deliveries (order_id);
create index if not exists stock_movements_item_id_idx on public.stock_movements (stock_item_id);

-- Row Level Security aktif TANPA policy: publishable/anon key tidak bisa
-- membaca atau menulis apa pun. Akses hanya dari server (DATABASE_URL atau
-- secret key).
alter table public.customers              enable row level security;
alter table public.users                  enable row level security;
alter table public.products               enable row level security;
alter table public.product_sizes          enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_items            enable row level security;
alter table public.order_status_histories enable row level security;
alter table public.deliveries             enable row level security;
alter table public.stock_items            enable row level security;
alter table public.stock_movements        enable row level security;
alter table public.expenses               enable row level security;
alter table public.employees              enable row level security;
alter table public.payrolls               enable row level security;
alter table public.garment_stock          enable row level security;
alter table public.garment_movements      enable row level security;
alter table public.cuttings               enable row level security;
alter table public.work_orders            enable row level security;
alter table public.work_submissions       enable row level security;
alter table public.cash_advances          enable row level security;

commit;
