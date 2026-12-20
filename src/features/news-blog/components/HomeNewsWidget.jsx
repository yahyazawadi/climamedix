import { useState, useEffect } from 'preact/hooks';
import { supabase } from '../../../utils/supabaseClient';
import { NewsFeed } from './NewsFeed';
import { Button } from '../../shared/components/Button';
import { extractSnippet } from '../../../utils/contentFormatter';

export function HomeNewsWidget({ lang, onNavigate }) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    async function fetchLatest() {
      try {
        const { data, error } = await supabase
          .from('news_articles_accessible')
          .select('*')
          .order('published_at', { ascending: false })
          .limit(3);

        if (error) throw error;
        
        const mappedArticles = (data || []).map(article => {
          let categoryKey = article.category || 'المناخ والصحة';
          if (article.category === 'climate_health') categoryKey = 'المناخ والصحة';
          else if (article.category === 'research') categoryKey = 'الأبحاث والابتكار';
          else if (article.category === 'opportunities') categoryKey = 'فرص وتطوير';
          else if (article.category === 'events') categoryKey = 'فعاليات ومؤتمرات';
          
          let categoryLabel = categoryKey;
          if (lang === 'en') {
            if (article.category === 'climate_health' || categoryKey === 'المناخ والصحة') categoryLabel = 'Climate & Health';
            else if (article.category === 'research' || categoryKey === 'الأبحاث والابتكار') categoryLabel = 'Research & Innovation';
            else if (article.category === 'opportunities' || categoryKey === 'فرص وتطوير') categoryLabel = 'Opportunities & Dev';
            else if (article.category === 'events' || categoryKey === 'فعاليات ومؤتمرات') categoryLabel = 'Events & Conferences';
          }

          const rawContent = lang === 'en' && article.content_en ? article.content_en : (article.content_ar || '');
          const summary = extractSnippet(rawContent, 100);

          return {
            id: article.id,
            title: lang === 'en' && article.title_en ? article.title_en : article.title_ar,
            title_ar: article.title_ar,
            title_en: article.title_en,
            summary: summary,
            content_ar: article.content_ar,
            content_en: article.content_en,
            categoryKey: categoryKey,
            category: categoryLabel,
            image: article.cover_image,
            author: article.author_name,
            date: new Date(article.published_at).toLocaleDateString(lang === 'en' ? 'en-US' : 'ar-SA', {
              year: 'numeric', month: 'long', day: 'numeric'
            }),
            views_count: article.views_count || 0,
            likes_count: article.likes_count || 0
          };
        });
        setArticles(mappedArticles);
      } catch (err) {
        console.error('Error fetching latest news:', err);
        setLoadError(
          lang === 'ar'
            ? 'تعذر تحميل أحدث الأخبار.'
            : 'Latest news is temporarily unavailable.'
        );
      } finally {
        setLoading(false);
      }
    }
    fetchLatest();
  }, [lang]);

  if (loading) return null;
  if (loadError) {
    return (
      <section className="figma-training-section" style={{ position: 'relative', zIndex: 10 }}>
        <div className="figma-section-container">
          <div role="alert" style={{ padding: '16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', textAlign: 'center' }}>
            {loadError}
          </div>
        </div>
      </section>
    );
  }
  if (articles.length === 0) return null;

  return (
    <section className="figma-training-section" style={{ position: 'relative', zIndex: 10 }}>
      <div className="figma-section-container">
        <h2 className="figma-section-title-main">
          {lang === 'ar' ? 'أحدث الأخبار والمقالات' : 'Latest News & Articles'}
        </h2>
        <NewsFeed 
          articles={articles} 
          lang={lang}
          hideFilters={true}
          horizontalScroll={true}
          onReadArticle={(article) => onNavigate('article', article.id)} 
        />
        <div style={{ textAlign: 'center', marginTop: '30px' }}>
          <Button variant="gradient" style={{ padding: '14px 36px' }} onClick={() => onNavigate('news')}>
            {lang === 'ar' ? 'تصفح جميع الأخبار' : 'Browse All News'}
          </Button>
        </div>
      </div>
    </section>
  );
}
