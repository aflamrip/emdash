# المخطط المتوقع (حقول المراجع والعلاقات)

الإضافة والموقع و`seed.json` يجب أن يتفقوا على **أسماء حقول واحدة**. الافتراضي هو مخطط `seed.json` الحالي.

## مخطط الموقع (`schema: "site"` — الافتراضي)
| العلاقة (slug) | الأب | الابن | حقل الطرف الأب | حقل الطرف الابن |
|---|---|---|---|---|
| `movies_director` | movies | people | `movies.director` | `people.director_movies` |
| `movies_peoples` | movies | people | `movies.peoples` | `people.peoples_movies` |
| `tv_director` | tv | people | `tv.director` | `people.director_tv` |
| `tv_peoples` | tv | people | `tv.peoples` | `people.peoples_tv` |
| `tv_seasons` | tv | seasons | `tv.seasons` | `seasons.tv` |
| `seasons_episodes` | seasons | episodes | `seasons.episodes` | `episodes.seasons` |

- **الكتابة**: عند إنشاء موسم تُرسل الإضافة `references: { tv: [seriesId] }` (طرف الابن يختار الآباء)، وللحلقة `references: { seasons: [seasonId] }`.
- **القراءة**: JSON-LD يقرأ حقول الطرف الأب (`tv.seasons`, `seasons.episodes`) وحقول `director`/`peoples`.

## المخطط القديم للإنتاج (`schema: "legacy"`)
`movies.director_movies`, `movies.people_movies`, `tv.director_tv`, `tv.people_tv`, `tv.seasons_tv`, `seasons.seasons_tv` (ابن)، `seasons.episodes`, `episodes.seasons`.

## مخطط مخصص
```js
moviesTvManagerPlugin({ schema: {
  movies:   { director: "...", cast: "..." },
  tv:       { director: "...", cast: "...", seasons: "..." },
  seasons:  { tv: "...", episodes: "..." },
  episodes: { season: "..." },
}});
```
المصدر: وثائق EmDash «Relations» — الروابط تُعلَن من طرف الأب، وحقول طرف الابن تُظهر الجهة المعاكسة.

## حقول البيانات المستخدمة
`title`, `excerpt`, `release` (سنة), `duration` (دقائق), `featured_image` (كائن صورة EmDash),
للحلقات: `episode_number`, `video`, `subtitle`, `duration`؛ للمواسم: `season_number`.
