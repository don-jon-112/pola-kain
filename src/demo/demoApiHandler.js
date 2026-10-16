// In-Browser Demo API Router for PolaKain
// Executes full business logic directly against IndexedDB without contacting external servers or Firebase

import {
  dbGetAll,
  dbGetById,
  dbFind,
  dbFilter,
  dbInsert,
  dbUpdate,
  dbDelete,
  resetDemoDatabase,
} from './indexedDbStore';
import { verifyPassword, hashPassword } from '../utils/crypto';

const generateId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

export async function handleDemoApiRequest(method, pathname, body = null, searchParams = new URLSearchParams()) {
  const normMethod = (method || 'GET').toUpperCase();
  const cleanPath = pathname.replace(/\/$/, ''); // strip trailing slash

  // ---------------------------------------------------------------------------
  // AUTH
  // ---------------------------------------------------------------------------
  if (normMethod === 'POST' && cleanPath === '/api/auth/login') {
    const { username, password } = body || {};
    if (!username || !password) {
      return { status: 400, data: { error: 'Username dan password wajib diisi' } };
    }

    const cleanIdentifier = username.trim().toLowerCase();
    const cleanPassword = password.trim();

    const user = await dbFind(
      'users',
      (u) =>
        u.username.toLowerCase() === cleanIdentifier ||
        (u.email && u.email.toLowerCase() === cleanIdentifier)
    );

    if (!user) {
      return { status: 401, data: { error: 'Username atau password salah' } };
    }

    let isPasswordValid = false;
    if (user.password === cleanPassword) {
      isPasswordValid = true;
    } else {
      isPasswordValid = await verifyPassword(cleanPassword, user.password);
    }

    if (!isPasswordValid) {
      return { status: 401, data: { error: 'Username atau password salah' } };
    }

    if (!user.active) {
      return { status: 403, data: { error: 'Akun Anda sedang dinonaktifkan oleh administrator' } };
    }

    let customerInfo = null;
    if (user.role === 'CUSTOMER' && user.customer_id) {
      customerInfo = await dbGetById('customers', user.customer_id);
    }

    const { password: _, ...safeUser } = user;
    return {
      status: 200,
      data: {
        user: safeUser,
        customer: customerInfo,
        must_change_password: Boolean(user.must_change_password),
      },
    };
  }

  if (normMethod === 'POST' && cleanPath === '/api/auth/change-password') {
    const { userId, oldPassword, newPassword } = body || {};
    if (!userId || !oldPassword || !newPassword) {
      return { status: 400, data: { error: 'Password lama dan password baru wajib diisi' } };
    }
    if (newPassword.length < 6) {
      return { status: 400, data: { error: 'Password baru minimal 6 karakter' } };
    }

    const user = await dbGetById('users', userId);
    if (!user) return { status: 404, data: { error: 'User tidak ditemukan' } };

    const isOldValid =
      user.password === oldPassword.trim() ||
      (await verifyPassword(oldPassword.trim(), user.password));

    if (!isOldValid) {
      return {
        status: 400,
        data: { error: 'Password lama tidak sesuai. Silakan masukkan password saat ini yang benar.' },
      };
    }

    const updated = await dbUpdate('users', userId, {
      password: newPassword.trim(),
      must_change_password: false,
    });

    const { password: _, ...safeUser } = updated;
    return { status: 200, data: { message: 'Password berhasil diperbarui', user: safeUser } };
  }

  // ---------------------------------------------------------------------------
  // USERS
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/users') {
    const users = await dbGetAll('users');
    const safeUsers = users.map(({ password, ...u }) => u);
    return { status: 200, data: safeUsers };
  }

  if (normMethod === 'POST' && cleanPath === '/api/users') {
    const { id, username, email, name, role, customer_id, initialPassword } = body || {};
    if (!username || !email || !name || !role) {
      return { status: 400, data: { error: 'Data user wajib diisi lengkap' } };
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    const existing = await dbFind(
      'users',
      (u) =>
        u.username.toLowerCase() === cleanUsername ||
        u.email.toLowerCase() === cleanEmail
    );
    if (existing) {
      return { status: 400, data: { error: 'Username atau Email sudah terdaftar' } };
    }

    const finalPassword = initialPassword || ('User' + Math.floor(1000 + Math.random() * 9000));
    const newUser = {
      id: id || generateId('usr'),
      username: cleanUsername,
      email: cleanEmail,
      password: finalPassword,
      name: name.trim(),
      role,
      customer_id: role === 'CUSTOMER' ? customer_id : null,
      must_change_password: true,
      active: true,
      created_at: new Date().toISOString(),
    };

    await dbInsert('users', newUser);
    const { password: _, ...safeUser } = newUser;
    return {
      status: 201,
      data: {
        user: safeUser,
        generatedPassword: finalPassword,
        message: `User berhasil dibuat dengan initial password: ${finalPassword}`,
      },
    };
  }

  const userResetMatch = cleanPath.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (normMethod === 'PUT' && userResetMatch) {
    const userId = userResetMatch[1];
    const user = await dbGetById('users', userId);
    if (!user) return { status: 404, data: { error: 'User tidak ditemukan' } };

    const tempPassword = body?.tempPassword || ('Reset' + Math.floor(1000 + Math.random() * 9000));
    await dbUpdate('users', userId, {
      password: tempPassword,
      must_change_password: true,
    });
    return {
      status: 200,
      data: {
        message: 'Password berhasil di-reset',
        temporaryPassword: tempPassword,
      },
    };
  }

  const userSetPassMatch = cleanPath.match(/^\/api\/users\/([^/]+)\/set-password$/);
  if (normMethod === 'PUT' && userSetPassMatch) {
    const userId = userSetPassMatch[1];
    const { newPassword } = body || {};
    if (!newPassword || newPassword.length < 6) {
      return { status: 400, data: { error: 'Password baru minimal 6 karakter' } };
    }
    const user = await dbGetById('users', userId);
    if (!user) return { status: 404, data: { error: 'User tidak ditemukan' } };

    await dbUpdate('users', userId, {
      password: newPassword.trim(),
      must_change_password: false,
    });
    return { status: 200, data: { message: 'Password berhasil diubah secara manual' } };
  }

  const userToggleMatch = cleanPath.match(/^\/api\/users\/([^/]+)\/toggle-active$/);
  if (normMethod === 'PUT' && userToggleMatch) {
    const userId = userToggleMatch[1];
    const user = await dbGetById('users', userId);
    if (!user) return { status: 404, data: { error: 'User tidak ditemukan' } };
    const updated = await dbUpdate('users', userId, { active: !user.active });
    return { status: 200, data: updated };
  }

  const userCustMatch = cleanPath.match(/^\/api\/users\/([^/]+)\/customer$/);
  if (normMethod === 'PUT' && userCustMatch) {
    const userId = userCustMatch[1];
    const { customer_id } = body || {};
    const user = await dbGetById('users', userId);
    if (!user) return { status: 404, data: { error: 'User tidak ditemukan' } };
    const updated = await dbUpdate('users', userId, { customer_id: customer_id || null });
    return { status: 200, data: { message: 'Lembaga customer berhasil diperbarui', user: updated } };
  }

  // ---------------------------------------------------------------------------
  // CUSTOMERS
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/customers') {
    const customers = await dbGetAll('customers');
    return { status: 200, data: customers };
  }

  if (normMethod === 'POST' && cleanPath === '/api/customers') {
    const { name, pic, phone, email, address } = body || {};
    if (!name || !phone) return { status: 400, data: { error: 'Nama instansi dan no telp wajib diisi' } };

    const customers = await dbGetAll('customers');
    const code = `CST-${String(customers.length + 1).padStart(3, '0')}`;
    const newCustomer = {
      id: generateId('cust'),
      code,
      name,
      pic: pic || '-',
      phone,
      email: email || '',
      address: address || '',
      created_at: new Date().toISOString(),
    };
    await dbInsert('customers', newCustomer);
    return { status: 201, data: newCustomer };
  }

  // ---------------------------------------------------------------------------
  // PRODUCTS & SIZES
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/products') {
    const activeOnly = searchParams.get('activeOnly') === 'true';
    let products = await dbGetAll('products');
    if (activeOnly) {
      products = products.filter((p) => p.active);
    }
    const allSizes = await dbGetAll('product_sizes');
    const result = products.map((prod) => ({
      ...prod,
      wage_per_piece: prod.wage_per_piece !== undefined ? Number(prod.wage_per_piece) : 10000,
      sizes: allSizes
        .filter((s) => s.product_id === prod.id && s.active)
        .map((s) => ({
          ...s,
          price: s.price !== undefined && s.price !== null ? Number(s.price) : Number(prod.price),
        }))
        .sort((a, b) => a.sort_order - b.sort_order),
    }));
    return { status: 200, data: result };
  }

  if (normMethod === 'POST' && cleanPath === '/api/products') {
    const { code, name, description, category, has_size, price, wage_per_piece, sizes } = body || {};
    if (!name || price === undefined) {
      return { status: 400, data: { error: 'Nama produk dan harga wajib diisi' } };
    }

    const newProdId = generateId('prod');
    const generatedCode = code || `PRD-${Date.now().toString().slice(-4)}`;
    const newProduct = {
      id: newProdId,
      code: generatedCode,
      name,
      description: description || '',
      category: category || 'Umum',
      has_size: Boolean(has_size),
      price: Number(price),
      wage_per_piece: wage_per_piece !== undefined ? Number(wage_per_piece) : 10000,
      active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await dbInsert('products', newProduct);

    const createdSizes = [];
    if (has_size && Array.isArray(sizes) && sizes.length > 0) {
      for (let idx = 0; idx < sizes.length; idx++) {
        const s = sizes[idx];
        const sizePrice = s.price !== undefined && s.price !== null && s.price !== '' ? Number(s.price) : Number(price);
        const sizeObj = {
          id: generateId('psz'),
          product_id: newProdId,
          size_code: s.size_code || String(s),
          size_name: s.size_name || `Size ${s.size_code || s}`,
          price: sizePrice,
          sort_order: idx + 1,
          active: true,
        };
        await dbInsert('product_sizes', sizeObj);
        createdSizes.push(sizeObj);
      }
    }

    return { status: 201, data: { ...newProduct, sizes: createdSizes } };
  }

  const prodPutMatch = cleanPath.match(/^\/api\/products\/([^/]+)$/);
  if (normMethod === 'PUT' && prodPutMatch) {
    const id = prodPutMatch[1];
    const { code, name, description, category, has_size, price, wage_per_piece, active, sizes } = body || {};
    const product = await dbGetById('products', id);
    if (!product) return { status: 404, data: { error: 'Produk tidak ditemukan' } };

    const updatedProduct = await dbUpdate('products', id, {
      ...(code !== undefined && { code }),
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(category !== undefined && { category }),
      ...(has_size !== undefined && { has_size: Boolean(has_size) }),
      ...(price !== undefined && { price: Number(price) }),
      ...(wage_per_piece !== undefined && { wage_per_piece: Number(wage_per_piece) }),
      ...(active !== undefined && { active: Boolean(active) }),
    });

    if (has_size && Array.isArray(sizes)) {
      const existingSizes = await dbFilter('product_sizes', (s) => s.product_id === id);
      for (const s of existingSizes) {
        await dbDelete('product_sizes', s.id);
      }
      const baseProductPrice = price !== undefined ? Number(price) : Number(product.price);
      for (let idx = 0; idx < sizes.length; idx++) {
        const s = sizes[idx];
        const sizePrice = s.price !== undefined && s.price !== null && s.price !== '' ? Number(s.price) : baseProductPrice;
        await dbInsert('product_sizes', {
          id: generateId('psz'),
          product_id: id,
          size_code: s.size_code || String(s),
          size_name: s.size_name || `Size ${s.size_code || s}`,
          price: sizePrice,
          sort_order: idx + 1,
          active: true,
        });
      }
    }

    const updatedSizes = await dbFilter('product_sizes', (s) => s.product_id === id && s.active);
    return { status: 200, data: { ...updatedProduct, sizes: updatedSizes } };
  }

  if (normMethod === 'DELETE' && prodPutMatch) {
    const id = prodPutMatch[1];
    const deleted = await dbDelete('products', id);
    if (!deleted) return { status: 404, data: { error: 'Produk tidak ditemukan' } };
    return { status: 200, data: { message: 'Produk berhasil dihapus secara permanen', success: true } };
  }

  // ---------------------------------------------------------------------------
  // ORDERS & SNAPSHOTS
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/orders') {
    const customerId = searchParams.get('customer_id');
    const status = searchParams.get('status');
    let orders = await dbGetAll('orders');

    if (customerId) {
      orders = orders.filter((o) => o.customer_id === customerId);
    }
    if (status) {
      orders = orders.filter((o) => o.status === status);
    }

    orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const allItems = await dbGetAll('order_items');
    const allDeliveries = await dbGetAll('deliveries');

    const populated = orders.map((ord) => {
      const items = allItems
        .filter((it) => it.order_id === ord.id)
        .map((it) => {
          const shipped = Number(it.shipped_quantity || 0);
          const qty = Number(it.quantity);
          return {
            ...it,
            shipped_quantity: shipped,
            remaining_quantity: Math.max(0, qty - shipped),
          };
        });

      const deliveries = allDeliveries
        .filter((d) => d.order_id === ord.id)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      const totalOrderedPcs = items.reduce((sum, it) => sum + it.quantity, 0);
      const totalShippedPcs = items.reduce((sum, it) => sum + it.shipped_quantity, 0);
      const totalRemainingPcs = Math.max(0, totalOrderedPcs - totalShippedPcs);

      return {
        ...ord,
        items,
        deliveries,
        delivery: deliveries[0] || null,
        total_ordered_pcs: totalOrderedPcs,
        total_shipped_pcs: totalShippedPcs,
        total_remaining_pcs: totalRemainingPcs,
        is_partially_delivered: totalShippedPcs > 0 && totalRemainingPcs > 0,
        is_fully_shipped: totalRemainingPcs === 0 && totalOrderedPcs > 0,
      };
    });

    return { status: 200, data: populated };
  }

  const orderSingleMatch = cleanPath.match(/^\/api\/orders\/([^/]+)$/);
  if (normMethod === 'GET' && orderSingleMatch) {
    const id = orderSingleMatch[1];
    const order = await dbGetById('orders', id);
    if (!order) return { status: 404, data: { error: 'Order tidak ditemukan' } };

    const rawItems = await dbFilter('order_items', (it) => it.order_id === id);
    const items = rawItems.map((it) => {
      const shipped = Number(it.shipped_quantity || 0);
      const qty = Number(it.quantity);
      return {
        ...it,
        shipped_quantity: shipped,
        remaining_quantity: Math.max(0, qty - shipped),
      };
    });

    const histories = (await dbFilter('order_status_histories', (h) => h.order_id === id)).sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at)
    );
    const deliveries = (await dbFilter('deliveries', (d) => d.order_id === id)).sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );

    const totalOrderedPcs = items.reduce((sum, it) => sum + it.quantity, 0);
    const totalShippedPcs = items.reduce((sum, it) => sum + it.shipped_quantity, 0);
    const totalRemainingPcs = Math.max(0, totalOrderedPcs - totalShippedPcs);

    return {
      status: 200,
      data: {
        ...order,
        items,
        histories,
        deliveries,
        delivery: deliveries[0] || null,
        total_ordered_pcs: totalOrderedPcs,
        total_shipped_pcs: totalShippedPcs,
        total_remaining_pcs: totalRemainingPcs,
        is_partially_delivered: totalShippedPcs > 0 && totalRemainingPcs > 0,
        is_fully_shipped: totalRemainingPcs === 0 && totalOrderedPcs > 0,
      },
    };
  }

  if (normMethod === 'POST' && cleanPath === '/api/orders') {
    const { customer_id, items, customer_message, created_by } = body || {};
    if (!customer_id || !Array.isArray(items) || items.length === 0) {
      return { status: 400, data: { error: 'Customer dan minimal satu item order wajib diisi' } };
    }

    const customer = await dbGetById('customers', customer_id);
    if (!customer) return { status: 404, data: { error: 'Customer tidak ditemukan' } };

    // Anti-duplicate rule
    const seenCombos = new Set();
    for (const it of items) {
      const pId = it.product_id || it.productId;
      const sCode = it.size_code || it.sizeCode || 'NOSIZE';
      const comboKey = `${pId}__${sCode}`;
      if (seenCombos.has(comboKey)) {
        return {
          status: 400,
          data: {
            error:
              'Validasi gagal: Kombinasi produk dan ukuran duplicate ditemukan. Produk dan ukuran yang sama tidak boleh dimasukkan lebih dari sekali dalam satu pesanan.',
          },
        };
      }
      seenCombos.add(comboKey);
      if (!it.quantity || Number(it.quantity) <= 0) {
        return { status: 400, data: { error: 'Jumlah / Quantity harus lebih besar dari 0' } };
      }
    }

    const allProducts = await dbGetAll('products');
    const allSizes = await dbGetAll('product_sizes');
    const orderItemsSnapshot = [];
    let totalOrderAmount = 0;
    const newOrderId = generateId('ord');

    for (const item of items) {
      const targetProdId = item.product_id || item.productId;
      const targetSizeCode = item.size_code || item.sizeCode;
      const product = allProducts.find((p) => p.id === targetProdId);
      if (!product || !product.active) {
        return { status: 400, data: { error: `Produk ID ${targetProdId} tidak aktif atau tidak ditemukan` } };
      }

      let sizeName = 'N/A';
      let sizeCode = null;
      if (product.has_size) {
        if (!targetSizeCode) {
          return { status: 400, data: { error: `Produk '${product.name}' wajib memilih ukuran` } };
        }
        const sizeObj = allSizes.find(
          (s) => s.product_id === product.id && s.size_code === String(targetSizeCode) && s.active
        );
        if (!sizeObj) {
          return { status: 400, data: { error: `Ukuran '${targetSizeCode}' tidak valid untuk '${product.name}'` } };
        }
        sizeCode = sizeObj.size_code;
        sizeName = sizeObj.size_name;
      }

      const qty = Number(item.quantity);
      let unitPrice = Number(product.price);
      if (product.has_size && sizeCode) {
        const sizeObj = allSizes.find(
          (s) => s.product_id === product.id && s.size_code === String(targetSizeCode) && s.active
        );
        if (sizeObj && sizeObj.price !== undefined && sizeObj.price !== null && Number(sizeObj.price) > 0) {
          unitPrice = Number(sizeObj.price);
        }
      }
      const totalPrice = qty * unitPrice;
      totalOrderAmount += totalPrice;

      const itemSnapshot = {
        id: generateId('oit'),
        order_id: newOrderId,
        product_id: product.id,
        product_code: product.code,
        product_name: product.name,
        size_code: sizeCode,
        size_name: sizeName,
        quantity: qty,
        shipped_quantity: 0,
        unit_price: unitPrice,
        total_price: totalPrice,
      };
      orderItemsSnapshot.push(itemSnapshot);
      await dbInsert('order_items', itemSnapshot);
    }

    const allOrders = await dbGetAll('orders');
    const orderNumber = `ORD-${new Date().getFullYear()}-${String(allOrders.length + 1).padStart(3, '0')}`;

    const newOrder = {
      id: newOrderId,
      order_number: orderNumber,
      customer_id: customer.id,
      customer_name: customer.name,
      customer_phone: customer.phone,
      customer_address: customer.address,
      status: 'REQUESTED',
      total_amount: totalOrderAmount,
      customer_message: customer_message || '',
      created_by: created_by || 'Customer',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await dbInsert('orders', newOrder);

    const initialHistory = {
      id: generateId('osh'),
      order_id: newOrderId,
      status: 'REQUESTED',
      notes: 'Pesanan diajukan oleh customer.',
      updated_by_name: customer.name,
      created_at: new Date().toISOString(),
    };
    await dbInsert('order_status_histories', initialHistory);

    return {
      status: 201,
      data: {
        message: 'Pesanan berhasil dibuat!',
        order: {
          ...newOrder,
          items: orderItemsSnapshot,
          histories: [initialHistory],
        },
      },
    };
  }

  const orderStatusMatch = cleanPath.match(/^\/api\/orders\/([^/]+)\/status$/);
  if (normMethod === 'PUT' && orderStatusMatch) {
    const id = orderStatusMatch[1];
    const { status, notes, updated_by_name } = body || {};
    const validStatuses = ['REQUESTED', 'CONFIRMED', 'REJECTED', 'PRODUCTION', 'READY', 'DELIVERING', 'COMPLETED', 'CANCELLED'];
    if (!validStatuses.includes(status)) {
      return { status: 400, data: { error: `Status tidak valid. Pilihan: ${validStatuses.join(', ')}` } };
    }

    const order = await dbGetById('orders', id);
    if (!order) return { status: 404, data: { error: 'Order tidak ditemukan' } };

    const updatedOrder = await dbUpdate('orders', id, { status });

    const historyEntry = {
      id: generateId('osh'),
      order_id: id,
      status,
      notes: notes || `Status diubah menjadi ${status}`,
      updated_by_name: updated_by_name || 'Owner',
      created_at: new Date().toISOString(),
    };
    await dbInsert('order_status_histories', historyEntry);

    // Auto delivery entry if READY
    let delivery = await dbFind('deliveries', (d) => d.order_id === id);
    if (status === 'READY' && !delivery) {
      delivery = {
        id: generateId('dlv'),
        order_id: id,
        order_number: order.order_number,
        customer_name: order.customer_name,
        delivery_date: new Date().toISOString().split('T')[0],
        delivery_method: 'Kurir Konveksi',
        recipient_name: order.customer_name,
        phone: order.customer_phone || '',
        address: order.customer_address || '',
        pic_name: 'Driver Konveksi',
        status: 'READY',
        notes: 'Siap dikirim',
        created_at: new Date().toISOString(),
        delivered_at: null,
      };
      await dbInsert('deliveries', delivery);
    } else if (status === 'DELIVERING' && delivery) {
      await dbUpdate('deliveries', delivery.id, { status: 'DELIVERING' });
    } else if (status === 'COMPLETED' && delivery) {
      await dbUpdate('deliveries', delivery.id, {
        status: 'DELIVERED',
        delivered_at: new Date().toISOString(),
      });
    }

    return {
      status: 200,
      data: {
        message: `Status order berhasil diperbarui ke ${status}`,
        order: updatedOrder,
        history: historyEntry,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // INVENTORY & STOCK MOVEMENTS
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/inventory') {
    const items = await dbGetAll('stock_items');
    const withAlert = items.map((it) => ({
      ...it,
      is_low_stock: it.quantity <= it.min_stock,
    }));
    return { status: 200, data: withAlert };
  }

  if (normMethod === 'POST' && cleanPath === '/api/inventory') {
    const { name, sku, category, quantity, unit, min_stock, location, cost_per_unit } = body || {};
    if (!name || quantity === undefined || !unit) {
      return { status: 400, data: { error: 'Nama, jumlah stok, dan satuan unit wajib diisi' } };
    }
    const newItem = {
      id: generateId('stk'),
      name,
      sku: sku || `STK-${Date.now().toString().slice(-4)}`,
      category: category || 'Bahan Baku',
      quantity: Number(quantity),
      unit,
      min_stock: Number(min_stock) || 0,
      location: location || 'Gudang Utama',
      cost_per_unit: Number(cost_per_unit) || 0,
      active: true,
      created_at: new Date().toISOString(),
    };
    await dbInsert('stock_items', newItem);
    return { status: 201, data: newItem };
  }

  if (normMethod === 'POST' && cleanPath === '/api/inventory/movement') {
    const { stock_item_id, type, quantity_change, notes, reference_order_id, created_by, record_expense, supplier_name } = body || {};
    const stockItem = await dbGetById('stock_items', stock_item_id);
    if (!stockItem) return { status: 404, data: { error: 'Barang stok tidak ditemukan' } };

    const delta = Number(quantity_change);
    const prevQty = stockItem.quantity;
    const newQty = Math.max(0, prevQty + delta);
    await dbUpdate('stock_items', stock_item_id, { quantity: newQty });

    const movement = {
      id: generateId('smv'),
      stock_item_id,
      stock_item_name: stockItem.name,
      type,
      quantity_change: delta,
      previous_quantity: prevQty,
      new_quantity: newQty,
      notes: notes || '',
      reference_order_id: reference_order_id || null,
      created_by: created_by || 'Owner',
      created_at: new Date().toISOString(),
    };
    await dbInsert('stock_movements', movement);

    if (type === 'PURCHASE' && record_expense && stockItem.cost_per_unit) {
      const expenseTotal = Math.abs(delta) * stockItem.cost_per_unit;
      await dbInsert('expenses', {
        id: generateId('exp'),
        date: new Date().toISOString().split('T')[0],
        category: 'Bahan Baku',
        title: `Beli ${stockItem.name} (${Math.abs(delta)} ${stockItem.unit})`,
        vendor_or_payee: supplier_name || 'Supplier Bahan',
        amount: expenseTotal,
        notes: notes || 'Otomatis dicatat dari transaksi stok masuk',
        created_at: new Date().toISOString(),
      });
    }

    return {
      status: 200,
      data: {
        message: 'Perubahan stok berhasil dicatat',
        stockItem: { ...stockItem, quantity: newQty },
        movement,
      },
    };
  }

  if (normMethod === 'GET' && cleanPath === '/api/inventory/movements') {
    const stockItemId = searchParams.get('stock_item_id');
    let movements = await dbGetAll('stock_movements');
    if (stockItemId) {
      movements = movements.filter((m) => m.stock_item_id === stockItemId);
    }
    movements.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { status: 200, data: movements };
  }

  // ---------------------------------------------------------------------------
  // DELIVERIES & SURAT JALAN
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/deliveries') {
    const deliveries = (await dbGetAll('deliveries')).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { status: 200, data: deliveries };
  }

  const deliverySingleMatch = cleanPath.match(/^\/api\/deliveries\/([^/]+)$/);
  if (normMethod === 'GET' && deliverySingleMatch) {
    const id = deliverySingleMatch[1];
    const delivery = await dbFind('deliveries', (d) => d.id === id || d.delivery_number === id);
    if (!delivery) return { status: 404, data: { error: 'Faktur pengiriman tidak ditemukan' } };
    return { status: 200, data: delivery };
  }

  if (normMethod === 'POST' && cleanPath === '/api/deliveries') {
    const { order_id, delivery_date, delivery_method, recipient_name, phone, address, pic_name, notes, items, created_by } = body || {};
    const order = await dbGetById('orders', order_id);
    if (!order) return { status: 404, data: { error: 'Order tidak ditemukan' } };

    const allOrderItems = await dbFilter('order_items', (it) => it.order_id === order_id);
    const deliveryItemsSnapshot = [];
    let totalShippedPcs = 0;
    let totalDeliveryAmount = 0;

    if (Array.isArray(items) && items.length > 0) {
      for (const shipReq of items) {
        const orderItem = allOrderItems.find((it) => it.id === shipReq.order_item_id);
        if (!orderItem) continue;
        const qtyToShip = Number(shipReq.quantity_shipped || 0);
        if (qtyToShip <= 0) continue;
        const currentShipped = Number(orderItem.shipped_quantity || 0);
        const remaining = Math.max(0, Number(orderItem.quantity) - currentShipped);

        if (qtyToShip > remaining) {
          return {
            status: 400,
            data: { error: `Jumlah kirim untuk '${orderItem.product_name}' melebihi sisa pesanan.` },
          };
        }

        const itemDeliveryTotal = qtyToShip * Number(orderItem.unit_price);
        totalShippedPcs += qtyToShip;
        totalDeliveryAmount += itemDeliveryTotal;

        deliveryItemsSnapshot.push({
          order_item_id: orderItem.id,
          product_code: orderItem.product_code,
          product_name: orderItem.product_name,
          size_code: orderItem.size_code,
          size_name: orderItem.size_name,
          ordered_quantity: Number(orderItem.quantity),
          previously_shipped: currentShipped,
          quantity_shipped: qtyToShip,
          remaining_quantity: remaining - qtyToShip,
          unit_price: Number(orderItem.unit_price),
          total_price: itemDeliveryTotal,
        });

        await dbUpdate('order_items', orderItem.id, {
          shipped_quantity: currentShipped + qtyToShip,
        });
      }
    } else {
      for (const orderItem of allOrderItems) {
        const currentShipped = Number(orderItem.shipped_quantity || 0);
        const remaining = Math.max(0, Number(orderItem.quantity) - currentShipped);
        if (remaining <= 0) continue;

        const itemDeliveryTotal = remaining * Number(orderItem.unit_price);
        totalShippedPcs += remaining;
        totalDeliveryAmount += itemDeliveryTotal;

        deliveryItemsSnapshot.push({
          order_item_id: orderItem.id,
          product_code: orderItem.product_code,
          product_name: orderItem.product_name,
          size_code: orderItem.size_code,
          size_name: orderItem.size_name,
          ordered_quantity: Number(orderItem.quantity),
          previously_shipped: currentShipped,
          quantity_shipped: remaining,
          remaining_quantity: 0,
          unit_price: Number(orderItem.unit_price),
          total_price: itemDeliveryTotal,
        });

        await dbUpdate('order_items', orderItem.id, {
          shipped_quantity: currentShipped + remaining,
        });
      }
    }

    if (deliveryItemsSnapshot.length === 0 || totalShippedPcs === 0) {
      return { status: 400, data: { error: 'Tidak ada kuantitas barang yang dikirim (> 0 pcs)' } };
    }

    const allDeliveries = await dbGetAll('deliveries');
    const deliveryNumber = `SJ-${new Date().getFullYear()}-${String(allDeliveries.length + 1).padStart(3, '0')}`;

    const newDelivery = {
      id: generateId('dlv'),
      delivery_number: deliveryNumber,
      order_id: order.id,
      order_number: order.order_number,
      customer_name: order.customer_name,
      delivery_date: delivery_date || new Date().toISOString().split('T')[0],
      delivery_method: delivery_method || 'Kurir Konveksi',
      recipient_name: recipient_name || order.customer_name,
      phone: phone || order.customer_phone || '',
      address: address || order.customer_address || '',
      pic_name: pic_name || 'Driver Konveksi',
      status: 'DELIVERING',
      notes: notes || '',
      total_shipped_pcs: totalShippedPcs,
      total_delivery_amount: totalDeliveryAmount,
      items: deliveryItemsSnapshot,
      created_at: new Date().toISOString(),
      delivered_at: null,
    };
    await dbInsert('deliveries', newDelivery);

    const refreshedItems = await dbFilter('order_items', (it) => it.order_id === order_id);
    const isAllShipped = refreshedItems.every((it) => (it.shipped_quantity || 0) >= it.quantity);
    const nextStatus = isAllShipped ? 'COMPLETED' : 'PARTIALLY_DELIVERED';
    const updatedOrder = await dbUpdate('orders', order.id, { status: nextStatus });

    const historyNote = isAllShipped
      ? `Pengiriman Terakhir (${deliveryNumber}): ${totalShippedPcs} pcs dikirim. Seluruh pesanan telah lengkap terkirim!`
      : `Pengiriman Bertahap (${deliveryNumber}): ${totalShippedPcs} pcs dikirim. Masih terdapat sisa pesanan.`;

    await dbInsert('order_status_histories', {
      id: generateId('osh'),
      order_id: order.id,
      status: nextStatus,
      notes: historyNote,
      updated_by_name: created_by || 'Owner',
      created_at: new Date().toISOString(),
    });

    return {
      status: 201,
      data: {
        message: `Pengiriman bertahap berhasil dibuat dengan nomor ${deliveryNumber}!`,
        delivery: newDelivery,
        order: updatedOrder,
      },
    };
  }

  const deliveryStatusMatch = cleanPath.match(/^\/api\/deliveries\/([^/]+)\/status$/);
  if (normMethod === 'PUT' && deliveryStatusMatch) {
    const id = deliveryStatusMatch[1];
    const { status, notes } = body || {};
    const delivery = await dbGetById('deliveries', id);
    if (!delivery) return { status: 404, data: { error: 'Data pengiriman tidak ditemukan' } };

    const updates = {
      status,
      ...(notes && { notes }),
      ...(status === 'DELIVERED' && { delivered_at: new Date().toISOString() }),
    };
    const updatedDelivery = await dbUpdate('deliveries', id, updates);

    if (status === 'DELIVERED') {
      const allOrderItems = await dbFilter('order_items', (it) => it.order_id === delivery.order_id);
      const isAllShipped = allOrderItems.every((it) => (it.shipped_quantity || 0) >= it.quantity);
      if (isAllShipped) {
        await dbUpdate('orders', delivery.order_id, { status: 'COMPLETED' });
      }
    }
    return { status: 200, data: updatedDelivery };
  }

  // ---------------------------------------------------------------------------
  // EXPENSES & FINANCE
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/expenses') {
    const expenses = (await dbGetAll('expenses')).sort((a, b) => new Date(b.date) - new Date(a.date));
    return { status: 200, data: expenses };
  }

  if (normMethod === 'POST' && cleanPath === '/api/expenses') {
    const { date, category, title, vendor_or_payee, amount, notes } = body || {};
    if (!title || !amount || !category) {
      return { status: 400, data: { error: 'Kategori, judul dan nominal pengeluaran wajib diisi' } };
    }
    const newExpense = {
      id: generateId('exp'),
      date: date || new Date().toISOString().split('T')[0],
      category,
      title,
      vendor_or_payee: vendor_or_payee || '-',
      amount: Number(amount),
      notes: notes || '',
      created_at: new Date().toISOString(),
    };
    await dbInsert('expenses', newExpense);
    return { status: 201, data: newExpense };
  }

  const expenseDelMatch = cleanPath.match(/^\/api\/expenses\/([^/]+)$/);
  if (normMethod === 'DELETE' && expenseDelMatch) {
    const id = expenseDelMatch[1];
    await dbDelete('expenses', id);
    return { status: 200, data: { message: 'Pengeluaran berhasil dihapus' } };
  }

  if (normMethod === 'GET' && cleanPath === '/api/finance/summary') {
    const orders = await dbGetAll('orders');
    const expenses = await dbGetAll('expenses');

    const revenueOrders = orders.filter((o) => o.status === 'COMPLETED');
    const totalRevenue = revenueOrders.reduce((sum, o) => sum + (o.total_amount || 0), 0);
    const pipelineRevenue = orders
      .filter((o) => ['CONFIRMED', 'PRODUCTION', 'READY', 'DELIVERING'].includes(o.status))
      .reduce((sum, o) => sum + (o.total_amount || 0), 0);

    const totalExpense = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const estimatedProfit = totalRevenue - totalExpense;

    const expensesByCategory = {};
    expenses.forEach((e) => {
      expensesByCategory[e.category] = (expensesByCategory[e.category] || 0) + e.amount;
    });

    return {
      status: 200,
      data: {
        totalRevenue,
        pipelineRevenue,
        totalExpense,
        estimatedProfit,
        completedOrderCount: revenueOrders.length,
        expensesByCategory,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // EMPLOYEES & PAYROLL
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/employees') {
    const employees = await dbGetAll('employees');
    return { status: 200, data: employees };
  }

  if (normMethod === 'POST' && cleanPath === '/api/employees') {
    const { name, phone, position, salary_type, base_rate } = body || {};
    if (!name || !position || base_rate === undefined) {
      return { status: 400, data: { error: 'Nama, posisi, dan tarif gaji wajib diisi' } };
    }
    const employees = await dbGetAll('employees');
    const newEmp = {
      id: generateId('emp'),
      employee_code: `EMP-${String(employees.length + 1).padStart(3, '0')}`,
      name,
      phone: phone || '',
      position,
      salary_type: salary_type || 'MONTHLY',
      base_rate: Number(base_rate),
      join_date: new Date().toISOString().split('T')[0],
      active: true,
    };
    await dbInsert('employees', newEmp);
    return { status: 201, data: newEmp };
  }

  const empPutMatch = cleanPath.match(/^\/api\/employees\/([^/]+)$/);
  if (normMethod === 'PUT' && empPutMatch) {
    const id = empPutMatch[1];
    const updated = await dbUpdate('employees', id, body);
    if (!updated) return { status: 404, data: { error: 'Pegawai tidak ditemukan' } };
    return { status: 200, data: updated };
  }

  if (normMethod === 'GET' && cleanPath === '/api/payrolls') {
    const payrolls = (await dbGetAll('payrolls')).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { status: 200, data: payrolls };
  }

  if (normMethod === 'POST' && cleanPath === '/api/payrolls') {
    const {
      employee_id,
      period,
      salary_type,
      production_items,
      base_salary,
      overtime,
      bonus,
      deduction,
      notes,
    } = body || {};

    const employee = await dbGetById('employees', employee_id);
    if (!employee) return { status: 404, data: { error: 'Pegawai tidak ditemukan' } };

    const effectiveType = salary_type || employee.salary_type || 'PIECE_RATE';
    let cleanedProductionItems = [];
    let totalPieces = 0;
    let computedBaseSalary = Number(base_salary ?? employee.base_rate);

    if (effectiveType === 'PIECE_RATE' && Array.isArray(production_items)) {
      cleanedProductionItems = production_items
        .map((it) => {
          const qty = Math.max(0, Number(it.quantity || 0));
          const rate = Math.max(0, Number(it.wage_per_piece || 0));
          return {
            product_id: it.product_id || '',
            product_name: it.product_name || 'Produk Seragam',
            quantity: qty,
            wage_per_piece: rate,
            subtotal: qty * rate,
          };
        })
        .filter((it) => it.quantity > 0);

      totalPieces = cleanedProductionItems.reduce((acc, it) => acc + it.quantity, 0);
      computedBaseSalary = cleanedProductionItems.reduce((acc, it) => acc + it.subtotal, 0);
    }

    const ot = Number(overtime || 0);
    const bon = Number(bonus || 0);
    const ded = Number(deduction || 0);
    const totalSal = computedBaseSalary + ot + bon - ded;

    const newPayroll = {
      id: generateId('prl'),
      employee_id: employee.id,
      employee_name: employee.name,
      position: employee.position,
      salary_type: effectiveType,
      period: period || 'Bulan Berjalan',
      production_items: cleanedProductionItems,
      total_pieces: totalPieces,
      base_salary: computedBaseSalary,
      overtime: ot,
      bonus: bon,
      deduction: ded,
      total_salary: totalSal,
      status: 'CALCULATED',
      payment_date: null,
      notes: notes || '',
      created_at: new Date().toISOString(),
    };

    await dbInsert('payrolls', newPayroll);
    return { status: 201, data: newPayroll };
  }

  const payrollStatusMatch = cleanPath.match(/^\/api\/payrolls\/([^/]+)\/status$/);
  if (normMethod === 'PUT' && payrollStatusMatch) {
    const id = payrollStatusMatch[1];
    const { status, payment_date } = body || {};
    const payroll = await dbGetById('payrolls', id);
    if (!payroll) return { status: 404, data: { error: 'Payroll tidak ditemukan' } };

    const updates = {
      status,
      ...(status === 'PAID' && {
        payment_date: payment_date || new Date().toISOString().split('T')[0],
      }),
    };
    const updated = await dbUpdate('payrolls', id, updates);

    if (status === 'PAID') {
      await dbInsert('expenses', {
        id: generateId('exp'),
        date: updates.payment_date,
        category: 'Payroll',
        title: `Gaji ${payroll.employee_name} (${payroll.period})`,
        vendor_or_payee: payroll.employee_name,
        amount: payroll.total_salary,
        notes: `Slip gaji ref #${payroll.id}`,
        created_at: new Date().toISOString(),
      });
    }

    return { status: 200, data: updated };
  }

  // ---------------------------------------------------------------------------
  // DASHBOARD STATS
  // ---------------------------------------------------------------------------
  if (normMethod === 'GET' && cleanPath === '/api/dashboard/stats') {
    const orders = await dbGetAll('orders');
    const stockItems = await dbGetAll('stock_items');
    const expenses = await dbGetAll('expenses');
    const deliveries = await dbGetAll('deliveries');

    const counts = {
      REQUESTED: 0,
      CONFIRMED: 0,
      PRODUCTION: 0,
      READY: 0,
      DELIVERING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      REJECTED: 0,
    };
    orders.forEach((o) => {
      if (counts[o.status] !== undefined) counts[o.status]++;
    });

    const completedRevenue = orders
      .filter((o) => o.status === 'COMPLETED')
      .reduce((sum, o) => sum + (o.total_amount || 0), 0);
    const totalExpense = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const lowStockCount = stockItems.filter((it) => it.quantity <= it.min_stock).length;
    const pendingDeliveries = deliveries.filter((d) => d.status !== 'DELIVERED').length;

    return {
      status: 200,
      data: {
        orderCounts: counts,
        totalOrders: orders.length,
        activeOrders: counts.CONFIRMED + counts.PRODUCTION + counts.READY + counts.DELIVERING,
        completedRevenue,
        totalExpense,
        estimatedProfit: completedRevenue - totalExpense,
        lowStockCount,
        pendingDeliveries,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // SYSTEM RESET (INDEXEDDB)
  // ---------------------------------------------------------------------------
  if (normMethod === 'POST' && (cleanPath === '/api/system/reset' || cleanPath === '/api/database/reset')) {
    const res = await resetDemoDatabase();
    return { status: 200, data: res };
  }

  // Endpoint fallback
  return { status: 404, data: { error: `Endpoint mock demo '${normMethod} ${cleanPath}' tidak ditemukan` } };
}
