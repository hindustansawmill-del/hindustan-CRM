import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: '.env' });

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ORG_ID = '11111111-1111-1111-1111-111111111101';
const BRANCH_HQ = '22222222-2222-2222-2222-222222222201';
const BRANCH_IND = '22222222-2222-2222-2222-222222222202';
const DEMO_PASSWORD = 'HsmDemo@1971!';

const DEMO_USERS = [
  { role: 'super_admin', email: 'superadmin@hindustansawmill.in', name: 'Vikram Rao (Super Admin)', branch: BRANCH_HQ },
  { role: 'owner', email: 'owner@hindustansawmill.in', name: 'Srinivasamurthy (Owner)', branch: BRANCH_HQ },
  { role: 'general_manager', email: 'gm@hindustansawmill.in', name: 'Prakash Kulkarni (GM)', branch: BRANCH_HQ },
  { role: 'accountant', email: 'accountant@hindustansawmill.in', name: 'Lakshmi Narayanan (Accountant)', branch: BRANCH_HQ },
  { role: 'sales_executive', email: 'sales@hindustansawmill.in', name: 'Karthik Shetty (Sales)', branch: BRANCH_HQ },
  { role: 'purchase_manager', email: 'purchase@hindustansawmill.in', name: 'Manjunath Hegde (Purchase)', branch: BRANCH_HQ },
  { role: 'inventory_manager', email: 'inventory@hindustansawmill.in', name: 'DeepakUrs (Inventory)', branch: BRANCH_HQ },
  { role: 'production_supervisor', email: 'production@hindustansawmill.in', name: 'Mahesh Gowda (Production)', branch: BRANCH_IND },
  { role: 'warehouse_manager', email: 'warehouse@hindustansawmill.in', name: 'Suresh Nayak (Warehouse)', branch: BRANCH_HQ },
  { role: 'hr_manager', email: 'hr@hindustansawmill.in', name: 'Kavitha Deshpande (HR)', branch: BRANCH_HQ },
  { role: 'employee', email: 'employee@hindustansawmill.in', name: 'Ravi Kumar (Staff)', branch: BRANCH_IND },
  { role: 'read_only_auditor', email: 'auditor@hindustansawmill.in', name: 'Narasimha Bhat (Auditor)', branch: BRANCH_HQ },
];

async function run() {
  const { data: rolesData, error: rolesErr } = await supabase
    .from('roles')
    .select('id, code')
    .eq('organization_id', ORG_ID);

  if (rolesErr || !rolesData) {
    console.error('Failed to fetch roles from Supabase:', rolesErr?.message);
    process.exit(1);
  }

  const roleMap = new Map(rolesData.map((r) => [r.code, r.id]));

  const { data: existingList, error: listErr } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });

  if (listErr) {
    console.error('Failed to list auth users:', listErr.message);
    process.exit(1);
  }

  const existingByEmail = new Map(
    (existingList?.users ?? []).map((u) => [u.email?.toLowerCase(), u])
  );

  for (const item of DEMO_USERS) {
    const roleId = roleMap.get(item.role);
    if (!roleId) {
      console.error(`Role not found in DB: ${item.role}`);
      continue;
    }

    let userId = existingByEmail.get(item.email.toLowerCase())?.id;

    if (!userId) {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: item.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: item.name },
      });

      if (createErr || !created.user) {
        console.error(`Failed creating auth user ${item.email}:`, createErr?.message);
        continue;
      }
      userId = created.user.id;
      console.log(`Created auth user: ${item.email} (${item.role})`);
    } else {
      console.log(`Found existing auth user: ${item.email} (${item.role})`);
    }

    const { error: profileErr } = await supabase.from('profiles').upsert(
      {
        id: userId,
        organization_id: ORG_ID,
        default_branch_id: item.branch,
        full_name: item.name,
        email: item.email,
        is_active: true,
      },
      { onConflict: 'id' }
    );

    if (profileErr) {
      console.error(`Failed upserting profile for ${item.email}:`, profileErr.message);
      continue;
    }

    const { error: urErr } = await supabase.from('user_roles').upsert(
      {
        user_id: userId,
        role_id: roleId,
        branch_id: item.branch,
      },
      { onConflict: 'user_id,role_id,branch_id' }
    );

    if (urErr) {
      console.error(`Failed assigning role for ${item.email}:`, urErr.message);
    }
  }

  console.log('\nDone! All 12 role demo users processed.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
