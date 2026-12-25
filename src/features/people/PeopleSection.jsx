import { useState, useEffect } from 'preact/hooks';
import { fetchPeople } from './peopleService';
import { PeopleManagerModal } from './PeopleManagerModal';
import { useAuth } from '../auth/hooks/useAuth';

export function PeopleSection({ kind, lang, cohortFilter = 'all', title, emptyText, onPeopleChange }) {
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const canManage = typeof hasPermission === 'function' && hasPermission('manage:people');

  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [managerOpen, setManagerOpen] = useState(false);

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const list = await fetchPeople({ kind });
      const safeList = Array.isArray(list) ? list : [];
      setPeople(safeList);
      if (typeof onPeopleChange === 'function') onPeopleChange(safeList);
    } catch (err) {
      console.error('Error loading people:', err);
      if (!silent) setPeople([]);
      setLoadError(
        isAr
          ? 'حدث خطأ أثناء تحميل القائمة.'
          : 'Failed to load directory entries.'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [kind]);

  const visible = cohortFilter === 'all'
    ? people
    : people.filter((p) => (p.cohort || '') === cohortFilter);

  const getInitials = (person) => {
    const raw = (isAr ? person.name_ar || person.name_en : person.name_en || person.name_ar) || '?';
    return raw.trim().slice(0, 2).toUpperCase();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '18px' }}>
        {title && <h2 className="au-heading" style={{ margin: 0 }}>{title}</h2>}
        {canManage && (
          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            style={{
              background: '#0b2849',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              padding: '8px 16px',
              fontSize: '14px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {kind === 'team'
              ? (isAr ? 'إدارة الفريق' : 'Manage Team')
              : (isAr ? 'إدارة الزملاء' : 'Manage Fellows')}
          </button>
        )}
      </div>

      {loading ? (
        <p className="au-body">{isAr ? 'جاري التحميل...' : 'Loading...'}</p>
      ) : loadError ? (
        <p className="au-body" role="alert" style={{ color: '#991b1b' }}>{loadError}</p>
      ) : visible.length === 0 ? (
        <p className="au-body" style={{ opacity: 0.78 }}>{emptyText}</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '18px',
          }}
        >
          {visible.map((person) => {
            const name = isAr ? (person.name_ar || person.name_en) : (person.name_en || person.name_ar);
            const role = isAr ? (person.role_ar || person.role_en) : (person.role_en || person.role_ar);
            const bio = isAr ? (person.bio_ar || person.bio_en) : (person.bio_en || person.bio_ar);
            return (
              <article
                key={person.id}
                style={{
                  background: '#f2f6f9',
                  border: '1px solid rgba(11, 40, 73, 0.12)',
                  borderRadius: '16px',
                  padding: '20px 16px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                {person.photo_url ? (
                  <img
                    src={person.photo_url}
                    alt={name}
                    loading="lazy"
                    style={{
                      width: '92px',
                      height: '92px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '3px solid #e8f6f0',
                    }}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    style={{
                      width: '92px',
                      height: '92px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #0b2849, #004c6d)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '26px',
                      fontWeight: 800,
                    }}
                  >
                    {getInitials(person)}
                  </div>
                )}

                <h3 style={{ margin: '6px 0 0', fontSize: '17px', fontWeight: 800, color: '#0b2849' }}>
                  {name}
                </h3>

                {role && (
                  <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#0e8a5c' }}>
                    {role}
                  </div>
                )}

                {person.cohort && kind === 'fellow' && (
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      padding: '3px 10px',
                      borderRadius: '999px',
                      background: '#e8f6f0',
                      color: '#0e8a5c',
                    }}
                  >
                    {isAr ? `دفعة ${person.cohort}` : `${person.cohort} Cohort`}
                  </span>
                )}

                {bio && (
                  <p style={{ margin: '4px 0 0', fontSize: '13px', lineHeight: 1.55, color: '#3d5470' }}>
                    {bio}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {managerOpen && (
        <PeopleManagerModal
          kind={kind}
          lang={lang}
          onClose={() => setManagerOpen(false)}
          onSaved={() => load({ silent: true })}
        />
      )}
    </div>
  );
}

