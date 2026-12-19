import os
import json
from datetime import datetime
import gspread
from google.oauth2.service_account import Credentials
from supabase import create_client

# Constants
SHEET_ID = "1ojawh-FJJFmg6t0oQ-4sjBmJDBSwbSgyX-ZCruMT3Wo"
COURSE_ID = "0509ec71-4043-43d4-9865-b3bca0510458"
SUPABASE_URL = "https://wzytekdfbjlbtvsbxuyi.supabase.co"
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
CREDENTIALS_FILE = "/home/ubuntu/climamedix_sync/google_credentials.json"

def fetch_all_paginated(supabase, table_name, select_cols, in_col, in_vals):
    all_rows = []
    from_idx = 0
    batch_size = 1000
    while True:
        res = (
            supabase.table(table_name)
            .select(select_cols)
            .in_(in_col, in_vals)
            .range(from_idx, from_idx + batch_size - 1)
            .execute()
        )
        data = res.data or []
        if data:
            all_rows.extend(data)
        if len(data) < batch_size:
            break
        from_idx += batch_size
    return all_rows

def sync_to_google_sheets():
    print(f"[{datetime.now().isoformat()}] Starting ClimaMedix sync to Google Sheets...")
    
    # 1. Connect Supabase
    supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
    
    # 2. Fetch Course & Lessons
    modules_res = (
        supabase.table("modules")
        .select("id, sequence_order, lessons(id, title_ar, sequence_order)")
        .eq("course_id", COURSE_ID)
        .order("sequence_order")
        .execute()
    )
    
    all_lessons = []
    for m in (modules_res.data or []):
        all_lessons.extend(m.get("lessons") or [])
    
    total_lessons = len(all_lessons)
    lesson_ids = [l["id"] for l in all_lessons]
    print(f"Total Course Lessons: {total_lessons}")

    # 3. Fetch Enrollments
    enr_res = (
        supabase.table("enrollments")
        .select("user_id, status, enrolled_at")
        .eq("course_id", COURSE_ID)
        .order("enrolled_at", desc=True)
        .execute()
    )
    enrollments = enr_res.data or []
    user_ids = [e["user_id"] for e in enrollments]
    print(f"Enrolled Students: {len(user_ids)}")

    # 4. Paginated fetch for completions and watch metrics
    completions = fetch_all_paginated(supabase, "lesson_completions", "user_id, lesson_id, completed_at", "lesson_id", lesson_ids)
    watch_metrics = fetch_all_paginated(supabase, "lesson_watch_metrics", "user_id, lesson_id, max_percentage_watched, actual_play_duration_seconds, updated_at", "lesson_id", lesson_ids)
    
    # 5. Fetch Profiles & Certificate Requests
    profiles = []
    if user_ids:
        # Fetch profiles in batches of 500 to avoid URL length limit
        for i in range(0, len(user_ids), 500):
            batch = user_ids[i:i+500]
            p_res = supabase.table("profiles").select("id, full_name, email, phone, country, created_at").in_("id", batch).execute()
            profiles.extend(p_res.data or [])
    
    cert_res = supabase.table("certificate_requests").select("user_id, requested_name_ar, requested_name_en, status, requested_at").eq("course_id", COURSE_ID).execute()
    cert_map = {c["user_id"]: c for c in (cert_res.data or [])}

    profiles_map = {p["id"]: p for p in profiles}

    # 6. Aggregate student completion states
    user_data = {}
    for uid in user_ids:
        user_data[uid] = {
            "completed_ids": set(),
            "total_watch_seconds": 0,
            "last_active": None
        }

    for c in completions:
        uid = c["user_id"]
        if uid in user_data:
            user_data[uid]["completed_ids"].add(c["lesson_id"])
            c_date = c.get("completed_at")
            if c_date:
                curr = user_data[uid]["last_active"]
                if not curr or c_date > curr:
                    user_data[uid]["last_active"] = c_date

    for w in watch_metrics:
        uid = w["user_id"]
        if uid in user_data:
            user_data[uid]["total_watch_seconds"] += (w.get("actual_play_duration_seconds") or 0)
            max_pct = float(w.get("max_percentage_watched") or 0)
            if max_pct >= 85.0:
                user_data[uid]["completed_ids"].add(w["lesson_id"])
            w_date = w.get("updated_at")
            if w_date:
                curr = user_data[uid]["last_active"]
                if not curr or w_date > curr:
                    user_data[uid]["last_active"] = w_date

    # 7. Build Rows
    rows = []
    headers = [
        "اسم الطالب",
        "البريد الإلكتروني",
        "رقم الهاتف",
        "الدولة",
        "الدروس المنجزة",
        "نسبة الإنجاز",
        "الحالة",
        "وقت المشاهدة (دقائق)",
        "طلب الشهادة",
        "الاسم للشهادة",
        "تاريخ التسجيل",
        "آخر نشاط",
        "User ID"
    ]

    for enr in enrollments:
        uid = enr["user_id"]
        p = profiles_map.get(uid, {})
        u = user_data.get(uid, {"completed_ids": set(), "total_watch_seconds": 0, "last_active": None})
        
        comp_count = len(u["completed_ids"])
        progress_pct = round((comp_count / total_lessons * 100)) if total_lessons > 0 else 0
        watch_mins = round(u["total_watch_seconds"] / 60)
        
        if progress_pct >= 100:
            status = "أتموا 100%"
        elif comp_count > 0 or u["total_watch_seconds"] > 0:
            status = "قيد التقدم"
        else:
            status = "لم يبدأوا"

        cert_req = cert_map.get(uid)
        cert_status = cert_req.get("status") if cert_req else "لم يطلب"
        cert_name = f"{cert_req.get('requested_name_ar', '')} / {cert_req.get('requested_name_en', '')}" if cert_req else "-"

        # Clean date strings
        enr_date = (enr.get("enrolled_at") or "")[:19].replace("T", " ")
        last_act = (u["last_active"] or "")[:19].replace("T", " ") if u["last_active"] else "-"

        rows.append([
            p.get("full_name") or "طالب",
            p.get("email") or "N/A",
            p.get("phone") or "-",
            p.get("country") or "-",
            f"{comp_count} / {total_lessons}",
            f"{progress_pct}%",
            status,
            watch_mins,
            cert_status,
            cert_name,
            enr_date,
            last_act,
            uid
        ])

    # Sort: Completed 100% first, then by progress desc
    rows.sort(key=lambda r: int(r[5].replace("%", "")), reverse=True)

    # 8. Connect to Google Sheets via gspread
    scopes = ["https://www.googleapis.com/auth/spreadsheets"]
    creds = Credentials.from_service_account_file(CREDENTIALS_FILE, scopes=scopes)
    gc = gspread.authorize(creds)
    
    sh = gc.open_by_key(SHEET_ID)
    ws = sh.get_worksheet(0)
    
    # Calculate local time (UTC+3 - Jerusalem/Amman/Riyadh timezone)
    from datetime import timezone, timedelta
    tz_local = timezone(timedelta(hours=3))
    now_local = datetime.now(tz_local)
    time_str = now_local.strftime("%I:%M %p")
    date_str = now_local.strftime("%Y-%m-%d")

    # Update both the main Spreadsheet Title and Tab Title
    try:
        sh.update_title(f"ClimaMedix - الطلاب (آخر تحديث: {time_str})")
    except Exception:
        pass

    ws.update_title(f"الطلاب (تحديث {time_str})")
    
    # Prepend summary timestamp row
    meta_row = [f"🟢 تم التحديث التلقائي بنجاح في: {date_str} الساعة {time_str} (بتوقيت القدس/مكة) - يتحدث دورياً كل ساعة", "", "", "", "", "", "", "", "", "", "", "", ""]
    
    sheet_data = [meta_row, headers] + rows
    
    # Overwrite worksheet
    ws.clear()
    ws.update(range_name="A1", values=sheet_data)
    
    # Format header nicely
    ws.format("A2:M2", {
        "backgroundColor": {"red": 0.04, "green": 0.16, "blue": 0.29},
        "textFormat": {"foregroundColor": {"red": 1.0, "green": 1.0, "blue": 1.0}, "bold": True},
        "horizontalAlignment": "CENTER"
    })
    ws.format("A1:M1", {
        "textFormat": {"italic": True, "bold": True, "foregroundColor": {"red": 0.1, "green": 0.5, "blue": 0.3}}
    })

    print(f"[{datetime.now().isoformat()}] Successfully synced {len(rows)} student records to Google Sheets!")

if __name__ == "__main__":
    sync_to_google_sheets()
