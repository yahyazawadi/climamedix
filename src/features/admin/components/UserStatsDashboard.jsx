import { useState, useEffect, useMemo } from 'preact/hooks';
import { useAuth } from '../../auth/hooks/useAuth';
import { supabase } from '../../../utils/supabaseClient';
import { GlassCard } from '../../shared/components/GlassCard';
import { BarChart, Users, Globe, Briefcase, Activity, Shield, X, User, RefreshCw, GraduationCap } from 'lucide-preact';
import { CourseAnalyticsPanel } from './CourseAnalyticsPanel';
import { normalizeCountryName } from '../../../utils/geoUtils';
import './UserStatsDashboard.css';

const ROLE_COLORS = {
  superadmin: '#ef4444',
  admin: '#8b5cf6',
  educator: '#3b82f6',
  researcher: '#10b981',
  subscriber: '#f59e0b',
  user: '#64748b'
};

const BRAND_COLORS = ['#15b47a', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#10b981', '#f43f5e', '#6366f1', '#14b8a6'];

export function UserStatsDashboard({ lang = 'ar' }) {
  const { userProfile, loading: authLoading } = useAuth();
  const isSuperadmin = userProfile?.role === 'superadmin';

  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState('');
  const [activeTab, setActiveTab] = useState('course-progress'); // default directly to course progress for superadmin

  // Modal State
  const [selectedCategory, setSelectedCategory] = useState(null); // { type: 'role', value: 'admin', title: 'Admins' }

  const fetchProfiles = async () => {
    if (!isSuperadmin) return;
    setLoading(true);
    setStatsError('');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setProfiles(data || []);
    } catch (err) {
      console.error('Error fetching stats:', err);
      setStatsError(
        lang === 'ar'
          ? 'حدث خطأ أثناء تحميل الإحصائيات.'
          : 'Failed to load statistics.'
      );
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfiles();
  }, [isSuperadmin]);

  const stats = useMemo(() => {
    const total = profiles.length;
    const online = profiles.filter(p => p.online).length;
    
    const roles = {};
    const countries = {};
    const professions = {};

    const now = new Date();
    const thirtyDaysAgo = new Date(now.setDate(now.getDate() - 30));
    let newSignups = 0;

    profiles.forEach(p => {
      const roleKey = p.role || (lang === 'ar' ? 'غير محدد' : 'Unknown');
      roles[roleKey] = (roles[roleKey] || 0) + 1;
      
      const rawCountry = p.country || (lang === 'ar' ? 'غير محدد' : 'Unknown');
      const country = normalizeCountryName(rawCountry, lang === 'ar') || rawCountry;
      countries[country] = (countries[country] || 0) + 1;
      
      const prof = p.profession || (lang === 'ar' ? 'غير محدد' : 'Unknown');
      professions[prof] = (professions[prof] || 0) + 1;
      
      if (new Date(p.created_at) >= thirtyDaysAgo) {
        newSignups++;
      }
    });

    // Sort arrays for rendering
    const rolesArr = Object.entries(roles).sort((a, b) => b[1] - a[1]);
    const countriesArr = Object.entries(countries).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const profsArr = Object.entries(professions).sort((a, b) => b[1] - a[1]).slice(0, 8);

    // Calculate conic gradient for Donut Chart
    let currentDegree = 0;
    const donutSlices = rolesArr.map(([role, count]) => {
      const percentage = (count / total) * 100;
      const start = currentDegree;
      const end = currentDegree + percentage;
      currentDegree = end;
      return `${ROLE_COLORS[role] || '#ccc'} ${start}% ${end}%`;
    });
    const donutGradient = `conic-gradient(${donutSlices.join(', ')})`;

    return { total, online, rolesArr, countriesArr, profsArr, newSignups, donutGradient };
  }, [profiles, lang]);

  const handleCategoryClick = (type, value, title) => {
    setSelectedCategory({ type, value, title });
  };

  const modalUsers = useMemo(() => {
    if (!selectedCategory) return [];
    return profiles.filter(p => {
      if (selectedCategory.type === 'role') return p.role === selectedCategory.value;
      if (selectedCategory.type === 'online') return p.online === selectedCategory.value;
      if (selectedCategory.type === 'country') {
        const rawC = p.country || (lang === 'ar' ? 'غير محدد' : 'Unknown');
        const c = normalizeCountryName(rawC, lang === 'ar') || rawC;
        return c === selectedCategory.value;
      }
      if (selectedCategory.type === 'profession') {
        const pr = p.profession || (lang === 'ar' ? 'غير محدد' : 'Unknown');
        return pr === selectedCategory.value;
      }
      return false;
    });
  }, [selectedCategory, profiles, lang]);

  if (authLoading) {
    return (
      <div className="admin-unauthorized">
        <div style={{ fontSize: '14px', opacity: 0.6 }}>{lang === 'ar' ? 'جاري التحقق من الصلاحيات...' : 'Verifying permissions...'}</div>
      </div>
    );
  }

  if (!isSuperadmin) {
    return (
      <div className="admin-unauthorized" style={{ textAlign: 'center', padding: '60px 20px' }}>
        <div style={{ maxWidth: '480px', margin: '0 auto', background: '#fee2e2', border: '1px solid #f87171', borderRadius: '16px', padding: '32px' }}>
          <h3 style={{ color: '#991b1b', margin: '0 0 10px 0' }}>{lang === 'ar' ? 'صلاحية خاصة بالمسؤول الرئيسي (Superadmin Only)' : 'Superadmin Only Access'}</h3>
          <p style={{ color: '#7f1d1d', fontSize: '14px', margin: 0 }}>
            {lang === 'ar' 
              ? 'هذه اللوحة وجميع إحصائيات الطلاب والمساقات حصرية فقط لحسابات المسؤول الرئيسي (Superadmin).' 
              : 'This analytics dashboard and all student progress data are strictly exclusive to Superadmin accounts.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`user-stats-dashboard ${lang === 'ar' ? 'rtl' : 'ltr'}`}>
      <div className="usd-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 className="usd-title">
              <BarChart className="usd-title-icon" size={28} />
              {lang === 'ar' ? 'لوحة التحليلات والإحصائيات' : 'Analytics & Statistics Dashboard'}
            </h1>
            <p className="usd-subtitle">
              {lang === 'ar' ? 'إحصائيات المستخدمين ومتابعة حضور وإنجاز طلاب المساق' : 'User statistics & Course student progress tracking'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            {activeTab === 'users' && (
              <button 
                className="usd-refresh-btn" 
                onClick={fetchProfiles} 
                disabled={loading}
              >
                <RefreshCw size={16} className={loading ? 'spinning' : ''} />
                {lang === 'ar' ? 'تحديث' : 'Refresh'}
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        {statsError && (
          <div role="alert" style={{ marginTop: '14px', padding: '12px 16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '14px' }}>
            {statsError}
          </div>
        )}
        <div style={{ display: 'flex', gap: '10px', marginTop: '20px', borderBottom: '1px solid rgba(11, 40, 73, 0.1)', paddingBottom: '12px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            style={{
              padding: '8px 18px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'users' ? '#004c6d' : 'rgba(11, 40, 73, 0.05)',
              color: activeTab === 'users' ? '#ffffff' : '#0b2849',
              fontWeight: '700',
              fontSize: '13.5px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Users size={16} />
            {lang === 'ar' ? 'إحصائيات المستخدمين العامة' : 'General User Stats'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('course-progress')}
            style={{
              padding: '8px 18px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'course-progress' ? '#15b47a' : 'rgba(21, 180, 122, 0.08)',
              color: activeTab === 'course-progress' ? '#ffffff' : '#15b47a',
              fontWeight: '700',
              fontSize: '13.5px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <GraduationCap size={18} />
            {lang === 'ar' ? 'تحليلات إنجاز وحضور الطلاب (خاص بالإدارة)' : 'Course Student Progress (Superadmin)'}
          </button>
        </div>
      </div>

      {activeTab === 'course-progress' ? (
        <CourseAnalyticsPanel lang={lang} />
      ) : loading ? (
        <div className="usd-loading">{lang === 'ar' ? 'جاري تحميل الإحصائيات...' : 'Loading stats...'}</div>
      ) : statsError ? null : (
        <div className="usd-content">
          {/* Top KPI Cards */}
          <div className="usd-kpi-grid">
            <GlassCard className="usd-kpi-card">
              <Users size={24} className="usd-kpi-icon text-primary" />
              <div className="usd-kpi-info">
                <h3>{lang === 'ar' ? 'إجمالي المستخدمين' : 'Total Users'}</h3>
                <p className="usd-kpi-value">{stats.total}</p>
              </div>
            </GlassCard>

            <GlassCard className="usd-kpi-card" onClick={() => handleCategoryClick('online', true, lang==='ar'?'المتصلون الآن':'Online Users')}>
              <Activity size={24} className="usd-kpi-icon text-success" />
              <div className="usd-kpi-info">
                <h3>{lang === 'ar' ? 'متصلون الآن' : 'Online Now'}</h3>
                <p className="usd-kpi-value">{stats.online}</p>
              </div>
            </GlassCard>

            <GlassCard className="usd-kpi-card">
              <BarChart size={24} className="usd-kpi-icon text-warning" />
              <div className="usd-kpi-info">
                <h3>{lang === 'ar' ? 'تسجيلات (آخر 30 يوم)' : 'Signups (Last 30 Days)'}</h3>
                <p className="usd-kpi-value">{stats.newSignups}</p>
              </div>
            </GlassCard>
          </div>

          <div className="usd-charts-grid">
            {/* Roles Breakdown - Donut Chart */}
            <GlassCard className="usd-chart-card">
              <h3 className="usd-chart-title">
                <Shield size={18} />
                {lang === 'ar' ? 'توزيع الأدوار' : 'Roles Distribution'}
              </h3>
              
              <div className="usd-donut-container">
                <div className="usd-donut-chart" style={{ background: stats.donutGradient }}>
                  <div className="usd-donut-hole">
                    <span>{stats.total}</span>
                    <small>{lang === 'ar' ? 'مستخدم' : 'Users'}</small>
                  </div>
                </div>
                
                <div className="usd-donut-legend">
                  {stats.rolesArr.map(([role, count]) => (
                    <div 
                      key={role} 
                      className="usd-legend-item interactive"
                      onClick={() => handleCategoryClick('role', role, `${lang === 'ar' ? 'أصحاب دور' : 'Users with role'}: ${role}`)}
                    >
                      <span className="usd-legend-color" style={{ backgroundColor: ROLE_COLORS[role] || '#ccc' }}></span>
                      <span className="usd-legend-label">{role}</span>
                      <span className="usd-legend-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>

            {/* Countries Breakdown - Horizontal Bars */}
            <GlassCard className="usd-chart-card">
              <h3 className="usd-chart-title">
                <Globe size={18} />
                {lang === 'ar' ? 'التوزيع الجغرافي' : 'Geographic Distribution'}
              </h3>
              <div className="usd-bar-list">
                {stats.countriesArr.map(([country, count], idx) => {
                  const percentage = Math.round((count / stats.total) * 100);
                  const color = BRAND_COLORS[idx % BRAND_COLORS.length];
                  return (
                    <div 
                      key={country} 
                      className="usd-bar-item interactive"
                      onClick={() => handleCategoryClick('country', country, `${lang === 'ar' ? 'مستخدمين من' : 'Users from'}: ${country}`)}
                    >
                      <div className="usd-bar-info">
                        <span className="usd-bar-label">{country}</span>
                        <span className="usd-bar-count">{count} ({percentage}%)</span>
                      </div>
                      <div className="usd-bar-track">
                        <div className="usd-bar-fill" style={{ width: `${percentage}%`, backgroundColor: color }}></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </GlassCard>

            {/* Professions Breakdown - Horizontal Bars */}
            <GlassCard className="usd-chart-card">
              <h3 className="usd-chart-title">
                <Briefcase size={18} />
                {lang === 'ar' ? 'المهن' : 'Professions'}
              </h3>
              <div className="usd-bar-list">
                {stats.profsArr.map(([prof, count], idx) => {
                  const percentage = Math.round((count / stats.total) * 100);
                  const color = BRAND_COLORS[(idx + 4) % BRAND_COLORS.length];
                  return (
                    <div 
                      key={prof} 
                      className="usd-bar-item interactive"
                      onClick={() => handleCategoryClick('profession', prof, `${lang === 'ar' ? 'مهنة' : 'Profession'}: ${prof}`)}
                    >
                      <div className="usd-bar-info">
                        <span className="usd-bar-label">{prof}</span>
                        <span className="usd-bar-count">{count} ({percentage}%)</span>
                      </div>
                      <div className="usd-bar-track">
                        <div className="usd-bar-fill" style={{ width: `${percentage}%`, backgroundColor: color }}></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* Users List Modal */}
      {selectedCategory && (
        <div className="usd-modal-overlay" onClick={() => setSelectedCategory(null)}>
          <GlassCard className="usd-modal-content" onClick={e => e.stopPropagation()}>
            <div className="usd-modal-header">
              <h3>{selectedCategory.title} <span>({modalUsers.length})</span></h3>
              <button className="usd-modal-close" onClick={() => setSelectedCategory(null)}>
                <X size={20} />
              </button>
            </div>
            
            <div className="usd-modal-list">
              {modalUsers.length === 0 ? (
                <div className="usd-modal-empty">{lang === 'ar' ? 'لا يوجد مستخدمين' : 'No users found'}</div>
              ) : (
                modalUsers.map(u => (
                  <div key={u.id} className="usd-modal-user">
                    {u.avatar_url ? (
                      <img src={u.avatar_url} alt="avatar" className="usd-modal-avatar" />
                    ) : (
                      <div className="usd-modal-avatar-placeholder"><User size={16} /></div>
                    )}
                    <div className="usd-modal-user-info">
                      <div className="usd-modal-user-name">{u.full_name || (lang === 'ar' ? 'بدون اسم' : 'Unnamed')}</div>
                      <div className="usd-modal-user-email">{u.email}</div>
                    </div>
                    {selectedCategory.type !== 'role' && (
                      <span className={`umd-role-badge role-${u.role}`}>{u.role}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
