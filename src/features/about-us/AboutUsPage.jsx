import iconEmpowerment from '../../assets/icons/icon_empowerment.svg';
import iconScience from '../../assets/icons/icon_science.svg';
import iconEmpowerment2 from '../../assets/icons/icon_empowerment2.svg';
import iconInnovation from '../../assets/icons/icon_innovation.svg';
import iconCommunity from '../../assets/icons/icon_community.svg';
import aboutBg from '../../assets/about_bg.webp';
import annaLindhLogo from '../../assets/partners/anna-lindh-foundation.jpg';
import { translations } from '../../i18n/translations';
import { PeopleSection } from '../people/PeopleSection';
import { EditableText } from '../site-content/EditableContent';

export function AboutUsPage({ onJoinClick, onNavigate, lang }) {
  const t = translations[lang] || translations.ar;
  const goToNetwork = () => {
    if (typeof onNavigate === 'function') onNavigate('network-membership');
    else if (typeof onJoinClick === 'function') onJoinClick();
  };

  return (
    <main className="au-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>

      {/* Background illustration kept for semantic DOM structure (now lightweight webp) */}
      <div className="au-bg-wrap" aria-hidden="true">
        <img src={aboutBg} alt="" className="au-bg-img" />
      </div>

      {/* ══ ABOUT CLIMAMEDIX ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{lang === 'ar' ? 'عن ClimaMedix' : 'About ClimaMedix'}</h2>
            <p className="au-body">
              {lang === 'ar'
                ? 'ClimaMedix منصة شبابية تُعنى بربط الصحة العامة بالتغير المناخي من خلال البحث العلمي، والتعليم، وبناء قدرات العاملين في القطاع الصحي، وتحويل المعرفة إلى أثر مجتمعي مستدام.'
                : 'ClimaMedix is a youth-led platform dedicated to connecting public health and climate change through scientific research, education, healthcare workforce capacity-building, and turning knowledge into sustainable community impact.'}
            </p>
          </div>
        </div>
      </section>

      {/* ══ VISION ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{t.ourVision}</h2>
            <p className="au-body">
              <EditableText
                contentKey="about.vision.text"
                lang={lang}
                fallbackAr={translations.ar.visionText}
                fallbackEn={translations.en.visionText}
                label={lang === 'ar' ? 'نص الرؤية' : 'Vision Text'}
              />
            </p>
          </div>
        </div>
      </section>

      {/* ══ MISSION ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{t.ourMission}</h2>
            <p className="au-body">
              <EditableText
                contentKey="about.mission.text"
                lang={lang}
                fallbackAr={translations.ar.missionText}
                fallbackEn={translations.en.missionText}
                label={lang === 'ar' ? 'نص المهمة' : 'Mission Text'}
              />
            </p>
          </div>
        </div>
      </section>

      {/* ══ VALUES ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{t.ourValues}</h2>

            <div className="au-values-grid">
              <div className="au-value-card">
                <div className="au-value-icon-wrap">
                  <img src={iconEmpowerment} alt={t.empowerment} />
                </div>
                <div>
                  <h3 className="au-value-title">{lang === 'ar' ? `${t.empowerment}:` : t.empowerment}</h3>
                  <p className="au-value-desc">{t.empowermentDesc}</p>
                </div>
              </div>

              <div className="au-value-card">
                <div className="au-value-icon-wrap">
                  <img src={iconScience} alt={t.scientificResearch} />
                </div>
                <div>
                  <h3 className="au-value-title">{lang === 'ar' ? `${t.scientificResearch}:` : t.scientificResearch}</h3>
                  <p className="au-value-desc">{t.scientificResearchDesc}</p>
                </div>
              </div>

              <div className="au-value-card">
                <div className="au-value-icon-wrap">
                  <img src={iconEmpowerment2} alt={t.empowerment} />
                </div>
                <div>
                  <h3 className="au-value-title">{lang === 'ar' ? 'التعاون:' : 'Collaboration'}</h3>
                  <p className="au-value-desc">{t.globalNetwork}</p>
                </div>
              </div>

              <div className="au-value-card">
                <div className="au-value-icon-wrap">
                  <img src={iconInnovation} alt={t.innovation} />
                </div>
                <div>
                  <h3 className="au-value-title">{lang === 'ar' ? `${t.innovation}:` : t.innovation}</h3>
                  <p className="au-value-desc">{t.innovationDesc}</p>
                </div>
              </div>
            </div>

            {/* 5th card — centered */}
            <div className="au-values-center-row">
              <div className="au-value-card">
                <div className="au-value-icon-wrap">
                  <img src={iconCommunity} alt={t.communityImpact} />
                </div>
                <div>
                  <h3 className="au-value-title">{lang === 'ar' ? `${t.communityImpact}:` : t.communityImpact}</h3>
                  <p className="au-value-desc">{t.communityImpactDesc}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══ WHAT WE DO ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{lang === 'ar' ? 'ماذا نفعل؟' : 'What We Do'}</h2>
            <ul className="au-checklist">
              <li>
                <strong>{lang === 'ar' ? 'البحث العلمي: ' : 'Scientific Research: '}</strong>
                {lang === 'ar'
                  ? 'دعم وإنتاج أبحاث في الصحة العامة والصحة المناخية.'
                  : 'Supporting and producing research in public health and climate health.'}
              </li>
              <li>
                <strong>{lang === 'ar' ? 'التعليم والتدريب: ' : 'Education & Training: '}</strong>
                {lang === 'ar'
                  ? 'تقديم برامج تعليمية وزمالات لبناء قدرات الكوادر الصحية.'
                  : 'Delivering educational programmes and fellowships to build healthcare workforce capacity.'}
              </li>
              <li>
                <strong>{lang === 'ar' ? 'المشاركة المجتمعية: ' : 'Community Engagement: '}</strong>
                {lang === 'ar'
                  ? 'دعم المبادرات الشبابية والمجتمعية.'
                  : 'Supporting youth-led and community initiatives.'}
              </li>
              <li>
                <strong>{lang === 'ar' ? 'الإعلام الصحي: ' : 'Health Media: '}</strong>
                {lang === 'ar'
                  ? 'نشر محتوى صحي موثوق ومبسط من خلال منصتنا الإعلامية نبض أخضر (Nabd Akhdar).'
                  : 'Publishing trusted, accessible health content through our media platform Nabd Akhdar.'}
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ══ PARTNERSHIPS ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{t.ourPartnerships}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px', marginTop: '12px' }}>
              <img
                src={annaLindhLogo}
                alt="Anna Lindh Foundation"
                loading="lazy"
                style={{ maxWidth: '300px', width: '100%', height: 'auto', objectFit: 'contain', borderRadius: '8px' }}
              />
              <a
                className="au-btn-secondary"
                href={`mailto:contact@climamedix.org?subject=${encodeURIComponent(lang === 'ar' ? 'طلب شراكة مع ClimaMedix' : 'Partnership Inquiry - ClimaMedix')}`}
              >
                {lang === 'ar' ? 'تواصل للشراكات' : 'Partner With Us'}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ══ HISTORY ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{lang === 'ar' ? 'تاريخنا' : 'Our History'}</h2>
            <p className="au-body">
              {lang === 'ar'
                ? 'انطلقت ClimaMedix في عام 2025 بهدف تعزيز العلاقة بين الصحة العامة والتغير المناخي. ومنذ ذلك الحين، عملت على تطوير برامج تعليمية وبحثية ومبادرات مجتمعية تهدف إلى تمكين الشباب والعاملين في القطاع الصحي وتعزيز دورهم في مواجهة التحديات الصحية والبيئية.'
                : 'ClimaMedix launched in 2025 to strengthen the link between public health and climate change. Since then, it has developed educational, research, and community programmes aimed at empowering youth and healthcare workers to address health and environmental challenges.'}
            </p>
          </div>
        </div>
      </section>

      {/* ══ OUR TEAM ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <PeopleSection
              kind="team"
              lang={lang}
              title={lang === 'ar' ? 'فريقنا' : 'Our Team'}
              emptyText={lang === 'ar' ? 'سيتم إضافة أعضاء الفريق قريباً.' : 'Team members will be added soon.'}
            />
          </div>
        </div>
      </section>

      {/* ══ COMMITMENT ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{lang === 'ar' ? 'التزامنا تجاه المجتمع' : 'Our Commitment to Community'}</h2>
            <p className="au-body">
              {lang === 'ar'
                ? 'نؤمن بأن المعرفة العلمية يجب ألا تبقى داخل الأبحاث والمؤسسات الأكاديمية، بل يجب أن تتحول إلى وعي وممارسات وحلول تسهم في بناء مجتمعات أكثر صحة واستدامة.'
                : 'We believe scientific knowledge should not remain inside papers and academic institutions, but should translate into awareness, practices, and solutions that build healthier, more sustainable communities.'}
            </p>
          </div>
        </div>
      </section>

      {/* ══ JOIN US ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{lang === 'ar' ? 'انضم إلينا' : 'Join Us'}</h2>
            <p className="au-body">
              {lang === 'ar'
                ? 'ساهم معنا في بناء مستقبل يجمع بين الصحة والمناخ والمعرفة.'
                : 'Join us in building a future that brings together health, climate, and knowledge.'}
            </p>
            <p className="au-body">
              {lang === 'ar' ? 'تواصل معنا للشراكات والتعاون: ' : 'Contact us for partnerships and collaboration: '}
              <a href="mailto:contact@climamedix.org" style={{ color: '#016c7f', fontWeight: 700 }}>contact@climamedix.org</a>
            </p>
            <div className="au-btn-actions">
              <button className="au-btn-primary" onClick={goToNetwork}>
                {lang === 'ar' ? 'الانضمام إلى المجتمع' : 'Join the Community'}
              </button>
            </div>
          </div>
        </div>
      </section>

    </main>
  );
}
