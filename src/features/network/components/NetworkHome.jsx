import { useEffect, useState } from 'preact/hooks';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkCms } from '../hooks/useNetworkData';
import { fetchUpcomingEvents } from '../services/networkApi';
import { FOCUS_AREA_SLUGS } from '../networkSchema';
import { Arrow, LinkButton } from './NetworkUi';
import { WorldDotMap } from './WorldDotMap';

function formatDate(iso, lang) {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  } catch {
    return iso?.slice(0, 10) || '';
  }
}

export function NetworkHome({ lang, go }) {
  const s = useNetworkStrings(lang);
  const content = useNetworkCms();
  const home = content('home', lang);
  const [events, setEvents] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchUpcomingEvents(3).then((rows) => alive && setEvents(Array.isArray(rows) ? rows : [])).catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <section class="cmn-hero" aria-labelledby="cmn-hero-title">
        <div class="cmn-container cmn-hero__grid">
          <div class="cmn-hero__text">
            <p class="cmn-eyebrow cmn-eyebrow--light">{home.heroEyebrow}</p>
            <h1 id="cmn-hero-title" class="cmn-hero__title">{home.heroTitle}</h1>
            <p class="cmn-hero__subtitle">{home.heroSubtitle}</p>
            <div class="cmn-actions">
              <LinkButton href="/network/membership?apply=1" onClick={() => go('network-membership', 'apply=1')}>
                {s.home.join}
              </LinkButton>
              <LinkButton variant="ghost-light" href="/network/about" onClick={() => go('network-about')}>
                {s.home.discover}
              </LinkButton>
            </div>
          </div>
          <WorldDotMap />
        </div>
      </section>

      <section class="cmn-section" aria-labelledby="cmn-who">
        <div class="cmn-container cmn-split">
          <h2 id="cmn-who" class="cmn-h2">{home.whoTitle}</h2>
          <div>
            <p class="cmn-lead">{home.whoBody}</p>
            <a
              href="/network/about"
              class="cmn-textlink"
              onClick={(e) => {
                e.preventDefault();
                go('network-about');
              }}
            >
              {s.home.learnMore} <Arrow lang={lang} />
            </a>
          </div>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" aria-labelledby="cmn-focus">
        <div class="cmn-container">
          <div class="cmn-section__head">
            <h2 id="cmn-focus" class="cmn-h2">{home.focusTitle}</h2>
            <p class="cmn-muted">{home.focusSubtitle}</p>
          </div>
          <ol class="cmn-focuslist">
            {FOCUS_AREA_SLUGS.map((slug, i) => {
              const f = content(`focus:${slug}`, lang);
              return (
                <li key={slug} class="cmn-focuslist__item">
                  <span class="cmn-focuslist__num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                  <div class="cmn-focuslist__body">
                    <h3 class="cmn-h3">{f.title}</h3>
                    <p class="cmn-muted">{f.summary}</p>
                  </div>
                  <a
                    href={`/network/focus-areas/${slug}`}
                    class="cmn-textlink cmn-focuslist__link"
                    onClick={(e) => {
                      e.preventDefault();
                      go(`network-focus:${slug}`);
                    }}
                  >
                    {s.home.explore[slug]} <Arrow lang={lang} />
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" aria-labelledby="cmn-benefits">
        <div class="cmn-container">
          <div class="cmn-section__head">
            <h2 id="cmn-benefits" class="cmn-h2">
              {lang === 'ar' ? 'مجتمع كلايما ميدكس — المزايا والفرص' : 'ClimaMedix Community'}
            </h2>
            <p class="cmn-muted">
              {lang === 'ar'
                ? 'عضوية مبنية على الالتزام والمشاركة الفاعلة'
                : 'Membership based on commitment and active engagement'}
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px', marginBottom: '24px' }}>
            {[
              { ar: 'التعاون البحثي', en: 'Research collaboration', descAr: 'انضم لفرق بحثية متعددة التخصصات', descEn: 'Join interdisciplinary research teams', target: 'research', href: '/research' },
              { ar: 'المنح والتدريب', en: 'Scholarships & training', descAr: 'مسارات تعليمية ومنح متخصصة', descEn: 'Training tracks and learning grants', target: 'courses', href: '/courses' },
              { ar: 'فرص المؤتمرات', en: 'Conference opportunities', descAr: 'مشاركات إقليمية ودولية', descEn: 'Regional and international participation', target: 'network-opportunities', href: '/network/opportunities' },
              { ar: 'التبادل الدولي', en: 'International exchanges', descAr: 'فرص التبادل والتدريب الخارجي', descEn: 'Global exchange programmes', target: 'network-opportunities', href: '/network/opportunities' },
              { ar: 'التشبيك المهني', en: 'Professional networking', descAr: 'تواصل مع مختصين من العالم العربي', descEn: 'Connect across health disciplines', target: 'network-community', href: '/network/community' },
              { ar: 'الإرشاد المتخصص', en: 'Expert mentorship', descAr: 'توجيه علمي ومهني مستمر', descEn: 'Guided mentorship from experts', target: 'fellows', href: '/fellows' },
              { ar: 'التمثيل الدولي', en: 'International representation', descAr: 'تمثيل كلايما ميدكس في المحافل', descEn: 'Represent ClimaMedix globally', target: 'network-contact', href: '/network/contact' },
              { ar: 'مزايا تعليمية مختارة', en: 'Selected learning benefits', descAr: 'وصول لمحتوى وموارد مختارة', descEn: 'Curated courses and resources', target: 'courses', href: '/courses' },
            ].map((item) => (
              <a
                key={item.en}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.target);
                }}
                style={{
                  display: 'block',
                  textDecoration: 'none',
                  background: '#ffffff',
                  color: 'var(--cmn-navy, #0b2849)',
                  border: '1px solid var(--cmn-line, rgba(11, 40, 73, 0.12))',
                  borderRadius: '12px',
                  padding: '16px',
                  transition: 'border-color 0.15s ease',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '15px', marginBottom: '4px' }}>
                  {lang === 'ar' ? item.ar : item.en}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--cmn-ink-2, #3d5470)', lineHeight: 1.45 }}>
                  {lang === 'ar' ? item.descAr : item.descEn}
                </div>
              </a>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <div style={{ background: '#fff', border: '1px solid var(--cmn-line, rgba(11, 40, 73, 0.12))', borderRadius: '14px', padding: '18px' }}>
              <h3 class="cmn-h3" style={{ color: 'var(--cmn-navy, #0b2849)', marginBottom: '6px' }}>
                {lang === 'ar' ? 'الأثر العلمي' : 'Scientific Impact'}
              </h3>
              <p class="cmn-muted" style={{ margin: 0 }}>
                {lang === 'ar'
                  ? 'أبحاث متعددة التخصصات وإنتاج معرفي مشترك'
                  : 'Interdisciplinary research and knowledge production'}
              </p>
            </div>
            <div style={{ background: '#fff', border: '1px solid var(--cmn-line, rgba(11, 40, 73, 0.12))', borderRadius: '14px', padding: '18px' }}>
              <h3 class="cmn-h3" style={{ color: 'var(--cmn-navy, #0b2849)', marginBottom: '6px' }}>
                {lang === 'ar' ? 'الأثر المجتمعي' : 'Community Impact'}
              </h3>
              <p class="cmn-muted" style={{ margin: 0 }}>
                {lang === 'ar'
                  ? 'تثقيف صحي مجاني للجمهور عبر نبض أخضر'
                  : 'Free public education through Nabd Akhdar'}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section class="cmn-section" aria-labelledby="cmn-cta">
        <div class="cmn-container">
          <div class="cmn-ctaband">
            <div>
              <h2 id="cmn-cta" class="cmn-h2 cmn-h2--light">{home.ctaTitle}</h2>
              <p class="cmn-ctaband__body">{home.ctaBody}</p>
            </div>
            <LinkButton href="/network/membership?apply=1" onClick={() => go('network-membership', 'apply=1')}>
              {s.home.applyNow}
            </LinkButton>
          </div>
        </div>
      </section>

      <section class="cmn-section cmn-section--tight" aria-labelledby="cmn-updates">
        <div class="cmn-container">
          <div class="cmn-section__head cmn-section__head--row">
            <div>
              <h2 id="cmn-updates" class="cmn-h2">{home.updatesTitle}</h2>
              <p class="cmn-muted">{home.updatesBody}</p>
            </div>
            <a
              href="/network/activities"
              class="cmn-textlink"
              onClick={(e) => {
                e.preventDefault();
                go('network-activities');
              }}
            >
              {s.home.viewAll} <Arrow lang={lang} />
            </a>
          </div>
          {events === null ? (
            <div class="cmn-updates cmn-updates--loading" aria-hidden="true">
              <div class="cmn-skeleton" /><div class="cmn-skeleton" /><div class="cmn-skeleton" />
            </div>
          ) : !Array.isArray(events) || events.length === 0 ? (
            <p class="cmn-empty">{s.home.noUpdates}</p>
          ) : (
            <ul class="cmn-updates">
              {events.map((ev) => (
                <li key={ev.id} class="cmn-update">
                  <time class="cmn-update__date" dateTime={ev.event_date}>{formatDate(ev.event_date, lang)}</time>
                  <h3 class="cmn-h3">{(lang === 'ar' ? ev.title_ar : ev.title_en) || ev.title_ar}</h3>
                  {(lang === 'ar' ? ev.type_ar : ev.type_en) && (
                    <p class="cmn-update__type">{lang === 'ar' ? ev.type_ar : ev.type_en}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
