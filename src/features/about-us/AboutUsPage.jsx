import iconEmpowerment from '../../assets/icons/icon_empowerment.svg';
import iconScience from '../../assets/icons/icon_science.svg';
import iconEmpowerment2 from '../../assets/icons/icon_empowerment2.svg';
import iconInnovation from '../../assets/icons/icon_innovation.svg';
import iconCommunity from '../../assets/icons/icon_community.svg';
import aboutBg from '../../assets/about_bg.webp';
import { translations } from '../../i18n/translations';
import { PeopleSection } from '../people/PeopleSection';
import { EditableText } from '../site-content/EditableContent';

export function AboutUsPage({ onJoinClick, lang }) {
  const t = translations[lang] || translations.ar;

  return (
    <main className="au-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>

      {/* Background illustration kept for semantic DOM structure (now lightweight webp) */}
      <div className="au-bg-wrap" aria-hidden="true">
        <img src={aboutBg} alt="" className="au-bg-img" />
      </div>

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
                  <h3 className="au-value-title">{lang === 'ar' ? 'شبكة عالمية:' : 'Global Network'}</h3>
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

      {/* ══ PARTNERSHIPS ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading">{t.ourPartnerships}</h2>
            <p className="au-body">
              {lang === 'ar'
                ? 'نعمل بالتعاون مع مؤسسات بحثية، جامعات، ومنظمات عالمية لدعم الأبحاث المتخصصة في الصحة البيئية. هذه الشراكات تتيح لنا تنفيذ دراسات موسعة، وتبادل الخبرات بين الباحثين، والمشاركة في المؤتمرات العلمية.'
                : 'We work in cooperation with research institutions, universities, and global organizations to support specialized research in environmental health. These partnerships allow us to conduct extensive studies, exchange expertise, and participate in scientific conferences.'}
            </p>
            <ul className="au-checklist">
              <li>
                {lang === 'ar'
                  ? 'للمؤسسات والجامعات والمنظمات الراغبة في بناء شراكة بحثية أو مجتمعية معنا، يمكنكم التواصل معنا مباشرة.'
                  : 'For institutions, universities, and organizations interested in building a research or community partnership with us, please reach out directly.'}
              </li>
              <li>
                {lang === 'ar'
                  ? 'إذا كنت مهتماً بالبحث العلمي في مجال الصحة والتغير المناخي، يمكنك الانضمام إلى فريق ClimaMedix البحثي.'
                  : 'If you are interested in scientific research in health and climate change, you can join the ClimaMedix research team.'}
              </li>
              <li>
                {lang === 'ar'
                  ? 'نحن نبحث عن باحثين وعلميين مهتمين بتطوير حلول علمية لمشاكل الصحة البيئية.'
                  : 'We look for researchers and scientists interested in developing scientific solutions to environmental health issues.'}
              </li>
              <li>
                {lang === 'ar'
                  ? 'شارك في أبحاثنا وكن جزءاً من فريق يقود التغيير العلمي نحو مستقبل صحي مستدام.'
                  : 'Participate in our research and be part of a team leading scientific change towards a healthy, sustainable future.'}
              </li>
            </ul>
            <div className="au-btn-actions">
              <a
                className="au-btn-secondary"
                href={`mailto:contact@climamedix.org?subject=${encodeURIComponent(lang === 'ar' ? 'طلب شراكة مع ClimaMedix' : 'Partnership Inquiry - ClimaMedix')}`}
              >
                {lang === 'ar' ? 'تواصل للشراكات' : 'Partner With Us'}
              </a>
              <button className="au-btn-primary" onClick={onJoinClick}>
                {lang === 'ar' ? 'انضم لفريق كلايماميدكس' : 'Join the ClimaMedix Team'}
              </button>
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
                ? 'بدأت ClimaMedix كمبادرة بحثية تهدف إلى سد الفجوة بين الصحة والتغير المناخي. منذ انطلاقنا، ركزنا على دعم الباحثين وتوفير بيئة علمية مناسبة لإجراء دراسات متخصصة تساهم في إيجاد حلول عملية للمشاكل الصحية الناتجة عن التغيرات البيئية.'
                : 'ClimaMedix began as a research initiative aiming to bridge the gap between health and climate change. Since our launch, we have focused on supporting researchers and providing an appropriate scientific environment to conduct specialized studies.'}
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
                ? 'نحن ملتزمون بنشر المعرفة العلمية، وتطوير أبحاث طبية قائمة على الأدلة، وتعزيز الوعي الصحي حول تأثيرات المناخ. هدفنا أن نجعل البحث العلمي أداة فعالة في بناء مجتمع صحي ومستدام للجميع.'
                : 'We are committed to disseminating scientific knowledge, developing evidence-based medical research, and promoting health awareness. Our goal is to make scientific research an effective tool in building a healthy and sustainable community.'}
            </p>
          </div>
        </div>
      </section>

    </main>
  );
}
