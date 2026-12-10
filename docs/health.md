# Проверка на час (`health.json`)

Всеки час (`.github/workflows/health.yml`, в :40 от cron-job.org; вграденият cron на GitHub в :23 UTC е резерва) порталът проверява колко са стари данните на петте проекта. Праговете са приети от Илиан на 29.11.2026 и са в [`health/checks.json`](../health/checks.json).

Личен проект, не е официален продукт на сертифициран доставчик.

## Как

- Файловете се четат от Pages с `?t=`, за да се заобиколи кешът. Клоновете се четат от GitHub API (времето на последния commit).
- При неуспешно четене има 3 опита с пауза 20 s. Ако и трите са неуспешни, това е проблем „не се чете“.
- Проверката чете полетата в самите файлове, а не `manifest.json`. Така работи и за проекти без манифест, и не зависи от това дали манифестът е записан.
- `max_age_min`: проблем, ако сега минус времето в полето е повече от прага.
- `daily` (fog-model-bulgaria): след `deadline_utc` (20:30 UTC) времето трябва да е от днес след `after_utc` (18:00 UTC). Преди това стига вчерашното.
- `errors_in`: проблем и когато някое летище в този обект има `error`.
- `min_count`: проблем, ако в списъка `list` има по-малко от `min` елемента (само ако файлът е пресен).
- `max_flag_share`: проблем, ако делът на елементите от `list` с даден флаг (по пътя `flags` в елемента, например `qc.flags`) е над прага (само ако файлът е пресен).
- От 10.12.2026 тук са и проверките, които досега правеше отделната `health.yml` във fogNowcast (решение на Илиан за общ контрол).

## Какво се проверява

| Проверка | Поле | Праг |
|---|---|---|
| nowcasting-public: кадри | `embed/data/frames.json` `generated_utc` | 90 мин |
| nowcasting-public: радар за летищата | `embed/data/airports.json` `radar_time` | 60 мин |
| nowcasting-public: SYNOP | `obs/synop_latest.json` `fetched_at` | 3 ч |
| airport-nowcast: таблица | `table.json` `created` | 100 мин |
| airport-nowcast: METAR на живо | `obs/metar_latest.json` `fetched_at` (от 6.12 е на airport-nowcast, nowcasting-public го спря) | 90 мин |
| airport-nowcast: архив | клон `archive-YYYY-MM` (на 1-во число и предишният) | 100 мин |
| MultiConvect: публикуване | `manifest.json` `generated_at` | 12 ч |
| MultiConvect: рън | `latest_points.json` `run` | 18 ч |
| MultiConvect: архив | клон `archive-points` | 13 ч |
| fog-model-bulgaria | `data/fog.json` `created`, грешки по летища | нов до 20:30 UTC |
| fogNowcast: НТУ | `obs/ntu_latest.json` `generated_at`; поне 50 станции; `qc.flags`: `late` и `fallback_unknown` до 50 %, `t_frozen` до 20 % | 45 мин |
| fogNowcast: последна заявка към НТУ | `obs/ntu_fetch_state.json` `last_request_at` (тръгват ли изпълненията, дори без нови данни) | 45 мин |
| fogNowcast: fog_points | `fog/fog_points.json` `generated_at` | 45 мин |
| fogNowcast: архив METAR | клон `archive-metar` | 30 ч |
| fogNowcast: архив на живо | клон `archive-live` | 60 мин |
| fogNowcast: архив резерва | клон `archive-fallback` | 60 мин |

`generated_at` на METAR и SYNOP в nowcasting-public е времето на пуска, дори когато съобщенията са от кеша. Затова се гледа `fetched_at`.

Не се проверяват: `model_compare` на nowcasting-public (GitHub го пуска средно на 8,5 ч вместо на час) и `archive-openmeteo` на fogNowcast (дотегля, докато запълни историята).

## Резултат

Клон `health`:

- `health.json`: `generated_at`, `source`, `ok` и за всяка проверка `status` (`ok` или `problem`), `time`, `age_min`, `detail`.
- `history/YYYY-MM.jsonl`: по един ред на пускане (`t`, `problems`, `age_min` по проверки). От него се прави дневното обобщение и се търсят повтарящите се проблеми.

## Issue

- Едно общо issue за всички проблеми: `health: проблеми с данните`, етикет `health`, назначено на ilianrvd.
- Отваря се при първия проблем. Докато е отворено, нищо ново не се отваря: при всяко пускане се обновява само текстът му (таблица на проблемните проверки, от кога траят, последно време, източник). Няма коментари, затова няма и нови известия.
- Затваря се със коментар, когато всички проверки са наред.
- Старите issue на проверка (`health: <id>`) се затварят при първото пускане с препратка към общото issue.
- Актуалният списък винаги е и в [`health.json`](https://github.com/ilianrvd/ilianrvd.github.io/blob/health/health.json).
