// Default bilingual copy for the Network pages.
// Admins can override any field from /admin/network -> Website Content;
// overrides are stored per section in public.network_cms_content and are
// merged field-by-field over these defaults (see mergeSection()).
//
// Field rules for the CMS editor: strings are edited as text, arrays of
// strings as one item per line. Keep every key present in both languages.

export const NETWORK_DEFAULTS = {
  home: {
    ar: {
      heroEyebrow: 'مبادرة من ClimaMedix',
      heroTitle: 'شبكة ClimaMedix للمهنيين',
      heroSubtitle: 'مجتمع إقليمي يجمع طلبة الصحة والمهنيين الصحيين والباحثين في العالم العربي للعمل معاً على قضايا الصحة والمناخ والاستدامة.',
      whoTitle: 'مجتمع متصل من أجل مستقبل أكثر صحة',
      whoBody: 'نربط بين من يعملون في الرعاية الصحية والبحث العلمي في المنطقة العربية، ونمنحهم مساحة للتعلّم والتعاون وتحويل المعرفة إلى أثر ملموس في مجتمعاتهم.',
      focusTitle: 'مجالات تركيزنا',
      focusSubtitle: 'خمسة مسارات للعمل المشترك، لكل منها صفحة وأنشطة خاصة.',
      ctaTitle: 'كن عضواً في الشبكة',
      ctaBody: 'العضوية مفتوحة لطلبة التخصصات الصحية والمهنيين الصحيين والباحثين. قدّم طلبك وسيراجعه فريق الشبكة.',
      updatesTitle: 'آخر المستجدات',
      updatesBody: 'تابع الفعاليات وورش العمل والفرص الجديدة التي تنشرها الشبكة.',
    },
    en: {
      heroEyebrow: 'An initiative of ClimaMedix',
      heroTitle: 'ClimaMedix Professionals Network',
      heroSubtitle: 'A regional community bringing together healthcare students, healthcare professionals and researchers across the Arab world to work on health, climate and sustainability.',
      whoTitle: 'A Connected Community for a Healthier Future',
      whoBody: 'We connect people working in healthcare and research across the Arab region, and give them a place to learn, collaborate and turn knowledge into real impact in their communities.',
      focusTitle: 'Our Focus Areas',
      focusSubtitle: 'Five tracks for working together, each with its own page and activities.',
      ctaTitle: 'Become a Member',
      ctaBody: 'Membership is open to healthcare students, healthcare professionals and researchers. Apply and the Network team will review your application.',
      updatesTitle: 'Latest Updates',
      updatesBody: 'Follow the events, workshops and new opportunities shared by the Network.',
    },
  },

  about: {
    ar: {
      title: 'عن الشبكة',
      whoTitle: 'من نحن',
      whoBody: 'شبكة ClimaMedix للمهنيين مجتمع إقليمي من طلبة الصحة والمهنيين الصحيين والباحثين، يعملون معاً على فهم العلاقة بين المناخ والصحة والاستجابة لها.',
      visionTitle: 'رؤيتنا',
      vision: 'منطقة عربية يقود فيها العاملون في القطاع الصحي العمل من أجل صحة أفضل في ظل مناخ متغير.',
      missionTitle: 'رسالتنا',
      mission: 'بناء مجتمع مهني متصل يدعم البحث العلمي، ويطوّر القدرات، ويشجع الممارسات الصحية المستدامة، ويحوّل المعرفة إلى مبادرات محلية.',
      whyTitle: 'لماذا هذه الشبكة مهمة',
      why: 'تواجه المنطقة العربية موجات حر أشد، وشحاً في المياه، وتلوثاً متزايداً في الهواء، وكلها تنعكس مباشرة على صحة الناس. ومع ذلك ما زال العاملون في الصحة في المنطقة يعملون غالباً بشكل منفرد. الشبكة تجمعهم حول أولويات مشتركة.',
      whoCanJoinTitle: 'من يمكنه الانضمام',
      whoCanJoin: ['طلبة التخصصات الصحية', 'المهنيون الصحيون', 'الباحثون في الصحة والمناخ والبيئة'],
      relationshipTitle: 'علاقتنا بـ ClimaMedix',
      relationship: 'شبكة ClimaMedix للمهنيين مبادرة تعمل تحت مظلة ClimaMedix، وتجمع مجتمعاً إقليمياً ملتزماً بتعزيز الصحة والمناخ والاستدامة في العالم العربي.',
    },
    en: {
      title: 'About the Network',
      whoTitle: 'Who We Are',
      whoBody: 'The ClimaMedix Professionals Network is a regional community of healthcare students, healthcare professionals and researchers working together to understand and respond to the links between climate and health.',
      visionTitle: 'Our Vision',
      vision: 'An Arab region where the health workforce leads action for better health in a changing climate.',
      missionTitle: 'Our Mission',
      mission: 'To build a connected professional community that supports scientific research, develops skills, encourages sustainable healthcare practice, and turns knowledge into local initiatives.',
      whyTitle: 'Why This Network Matters',
      why: 'The Arab region faces stronger heatwaves, water scarcity and rising air pollution, all of which affect people’s health directly. Yet health workers in the region still often work in isolation. The Network brings them together around shared priorities.',
      whoCanJoinTitle: 'Who Can Join',
      whoCanJoin: ['Healthcare students', 'Healthcare professionals', 'Researchers in health, climate and environment'],
      relationshipTitle: 'Relationship with ClimaMedix',
      relationship: 'ClimaMedix Professionals Network is an initiative operating under ClimaMedix, bringing together a regional community committed to advancing health, climate, and sustainability across the Arab world.',
    },
  },

  contact: {
    ar: {
      title: 'تواصل معنا',
      intro: 'لديك سؤال عن الشبكة أو العضوية أو تريد التعاون معنا؟ راسلنا وسيرد عليك فريق الشبكة.',
      email: 'contact@climamedix.org',
      linkedinUrl: '',
      instagramUrl: '',
    },
    en: {
      title: 'Contact',
      intro: 'Have a question about the Network or membership, or want to work with us? Send us a message and the Network team will get back to you.',
      email: 'contact@climamedix.org',
      linkedinUrl: '',
      instagramUrl: '',
    },
  },

  'focus:research': {
    ar: {
      title: 'البحث والتعاون العلمي',
      summary: 'مجموعات بحثية ومشاريع مشتركة حول الصحة والمناخ في المنطقة.',
      intro: 'ندعم الأعضاء في بناء فرق بحثية عابرة للدول، وتطوير مقترحات مشتركة، ونشر نتائجهم.',
      highlights: ['مجموعات بحثية حسب الموضوع', 'دعوات للتعاون في مشاريع قائمة', 'مراجعة الأقران بين الأعضاء', 'عرض منشورات الأعضاء'],
    },
    en: {
      title: 'Research & Scientific Collaboration',
      summary: 'Research groups and joint projects on health and climate in the region.',
      intro: 'We help members build cross-country research teams, develop joint proposals and publish their findings.',
      highlights: ['Topic-based research groups', 'Calls to collaborate on ongoing projects', 'Peer review among members', 'A showcase for member publications'],
    },
  },
  'focus:education': {
    ar: {
      title: 'التعليم وبناء القدرات',
      summary: 'ورش عمل وندوات ودورات لتطوير مهارات الأعضاء.',
      intro: 'نقدم جلسات تدريبية قصيرة وورش عمل تطبيقية بالتعاون مع المركز التعليمي في ClimaMedix.',
      highlights: ['ورش عمل تطبيقية', 'ندوات عبر الإنترنت', 'دورات المركز التعليمي', 'جلسات تطوير المهارات'],
    },
    en: {
      title: 'Education & Capacity Building',
      summary: 'Workshops, webinars and courses to build members’ skills.',
      intro: 'We run short training sessions and hands-on workshops together with the ClimaMedix Learning Hub.',
      highlights: ['Hands-on workshops', 'Webinars', 'Learning Hub courses', 'Skill-building sessions'],
    },
  },
  'focus:sustainability': {
    ar: {
      title: 'الرعاية الصحية المستدامة',
      summary: 'مستشفيات مستدامة وخفض البصمة الكربونية للقطاع الصحي.',
      intro: 'نجمع المشاريع ودراسات الحالة من المنطقة العربية التي تجعل الرعاية الصحية أقل أثراً على البيئة وأكثر قدرة على الصمود.',
      highlights: ['المستشفيات المستدامة', 'البصمة الكربونية للرعاية الصحية', 'مشاريع الصحة والمناخ', 'دراسات حالة من المنطقة العربية'],
    },
    en: {
      title: 'Sustainable Healthcare',
      summary: 'Sustainable hospitals and a lower carbon footprint for healthcare.',
      intro: 'We gather projects and case studies from the Arab region that make healthcare lighter on the environment and more resilient.',
      highlights: ['Sustainable hospitals', 'Healthcare’s carbon footprint', 'Climate and health projects', 'Case studies from the Arab region'],
    },
  },
  'focus:advocacy': {
    ar: {
      title: 'المشاركة المجتمعية والمناصرة',
      summary: 'حملات توعية ومبادرات محلية وأنشطة للصحة العامة.',
      intro: 'نساعد الأعضاء على إطلاق حملات توعية ومبادرات محلية، ونربطهم بمتطوعين وشركاء في مجتمعاتهم.',
      highlights: ['حملات توعية', 'مبادرات محلية', 'أنشطة الصحة العامة', 'فرص تطوع'],
    },
    en: {
      title: 'Community Engagement & Advocacy',
      summary: 'Awareness campaigns, local initiatives and public health activities.',
      intro: 'We help members launch awareness campaigns and local initiatives, and connect them with volunteers and partners in their communities.',
      highlights: ['Awareness campaigns', 'Local initiatives', 'Public health activities', 'Volunteering'],
    },
  },
  'focus:opportunities': {
    ar: {
      title: 'الفرص والتشبيك',
      summary: 'زمالات ومنح ومؤتمرات وفرص تدريب وتطوع.',
      intro: 'ننشر الفرص المناسبة لأعضاء الشبكة، ونتيح لهم مشاركة الفرص التي يعرفونها مع زملائهم.',
      highlights: ['زمالات ومنح', 'مؤتمرات', 'تدريب', 'تطوع'],
    },
    en: {
      title: 'Opportunities & Networking',
      summary: 'Fellowships, grants, conferences, training and volunteering.',
      intro: 'We share opportunities that suit Network members, and let members pass on opportunities they know about to their peers.',
      highlights: ['Fellowships and grants', 'Conferences', 'Training', 'Volunteering'],
    },
  },
};

/**
 * Calls to action on each focus-area page.
 * kind: 'nav'    -> go to a view (public)
 *       'member' -> members-only: non-members see the join gate
 */
export const FOCUS_ACTIONS = {
  research: [
    { id: 'join_group', kind: 'member' },
    { id: 'propose_project', kind: 'member' },
    { id: 'submit_research', kind: 'member' },
  ],
  education: [
    { id: 'view_sessions', kind: 'nav', view: 'network-activities' },
    { id: 'register_training', kind: 'nav', view: 'courses' },
    { id: 'become_trainer', kind: 'nav', view: 'network-contact', param: 'topic=trainer' },
  ],
  sustainability: [
    { id: 'explore_projects', kind: 'nav', view: 'network-activities' },
    { id: 'submit_initiative', kind: 'member' },
    { id: 'collaborate', kind: 'nav', view: 'network-contact', param: 'topic=collaboration' },
  ],
  advocacy: [
    { id: 'join_initiative', kind: 'nav', view: 'network-activities' },
    { id: 'share_campaign', kind: 'member' },
    { id: 'volunteer', kind: 'nav', view: 'network-contact', param: 'topic=volunteer' },
  ],
  opportunities: [
    { id: 'view_opportunities', kind: 'nav', view: 'network-opportunities' },
    { id: 'apply', kind: 'nav', view: 'network-opportunities' },
    { id: 'share_opportunity', kind: 'member' },
  ],
};

/** Merge CMS overrides over defaults, field by field, ignoring unknown keys and empty values. */
export function mergeSection(sectionKey, lang, cmsRow) {
  const base = NETWORK_DEFAULTS[sectionKey]?.[lang] || NETWORK_DEFAULTS[sectionKey]?.en || {};
  const override = cmsRow ? (lang === 'ar' ? cmsRow.content_ar : cmsRow.content_en) : null;
  if (!override || typeof override !== 'object') return { ...base };
  const out = { ...base };
  for (const key of Object.keys(base)) {
    const v = override[key];
    if (Array.isArray(base[key])) {
      if (Array.isArray(v) && v.some((x) => typeof x === 'string' && x.trim())) {
        out[key] = v.filter((x) => typeof x === 'string' && x.trim());
      }
    } else if (typeof v === 'string' && (v.trim() || key.endsWith('Url'))) {
      out[key] = v;
    }
  }
  return out;
}
