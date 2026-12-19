import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';

const supabaseAdmin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function checkAndCreate() {
  console.log('🔍 Checking if assignment_submissions table exists...');
  
  // First, check if the table exists
  const { data: test, error: testErr } = await supabaseAdmin
    .from('assignment_submissions')
    .select('id')
    .limit(1);
  
  if (!testErr) {
    console.log('✅ Table already exists! Rows found:', test?.length);
    
    // Count all submissions
    const { count } = await supabaseAdmin
      .from('assignment_submissions')
      .select('*', { count: 'exact', head: true });
    console.log('Total submissions:', count);
    return;
  }
  
  console.log('❌ Table does NOT exist. Error:', testErr.message);
  console.log('');
  console.log('You need to run this SQL in your Supabase SQL Editor:');
  console.log('');
  console.log(`-- ============================================
-- CREATE assignment_submissions TABLE
-- Run this in Supabase Dashboard > SQL Editor
-- ============================================

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  file_url TEXT,
  file_name TEXT,
  solution_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT DEFAULT 'submitted',
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;

-- RLS Policies (students can manage their own, admins can see all)
CREATE POLICY "Users can insert own submissions" ON public.assignment_submissions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own submissions" ON public.assignment_submissions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can update own submissions" ON public.assignment_submissions
  FOR UPDATE USING (auth.uid() = user_id);

-- Service role bypass (for admin API)
CREATE POLICY "Service role full access" ON public.assignment_submissions
  USING (true)
  WITH CHECK (true);
`);
}

checkAndCreate().catch(console.error);
