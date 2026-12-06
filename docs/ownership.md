# Кой какво тегли

Един източник има един собственик. Източник = доставчик плюс достъп: GRIB от DWD и точки от Open-Meteo са различни източници, дори за един модел.

Какви полета тегли и ползва всеки проект, двойното теглене и разминаванията с тази таблица: [fields.md](fields.md).

| Източник | Собственик | Бележка |
|---|---|---|
| ICON-EU: живи GRIB от DWD (`/weather/nwp/v1/m/`, нативна мрежа) | airport-nowcast | Решено 04.12.2026. След 30.11.2026 DWD спря регулярната мрежа на ICON-EU (стария път `/weather/nwp/icon-eu/grib/`), а новият поток е само на нативна мрежа и без VIS. Общият модул `icon_native.py` превръща към мрежа 0.0625° за България. nowcasting-public и MultiConvect ползват същия модул. |
| GFS, IFS: GRIB мрежи | MultiConvect | Решено 25.11.2026. Само за конвективната карта: GFS `CPRAT`, IFS `cp` (резерва `tp`), 0–48 ч. `latest_points.json` (26 точки: 5 летища и 21 станции на НТУ, f000–f030, на всеки рън 00/06/12/18, архив в клон `archive-points`) е само от ICON-EU, свален от MultiConvect с общия модул (виж реда за ICON-EU). |
| Видимост: MOSMIX_L от DWD | airport-nowcast | Решено 03.12.2026. Заменя VIS от ICON-EU за LBSF, LBWN, LBBG и LBPD (`output/mosmix.json`). LBGO няма станция в MOSMIX: видимостта там е средно от ALADIN и IFS (точки от Open-Meteo). MultiConvect не го ползва: таблицата за LBSF е само от ICON-EU, а мъглата там е от `ww` (`docs/lbsf_table.md` в MultiConvect). |
| IFS, GFS, ALADIN: точки от Open-Meteo | airport-nowcast | ALADIN се кешира по прогон, IFS и GFS се теглят при всяко пускане. ICON airport-nowcast взима от DWD, не от Open-Meteo (`route.html` чете ICON-EU от Open-Meteo в браузъра). |
| ICON-EU: профили от Open-Meteo | fog-model-bulgaria | |
| IFS, ICON-EU, GFS: исторически прогнози от Open-Meteo | fogNowcast | Решено 28.11.2026. Клон `archive-openmeteo`, от 2022 (ICON-EU от 2022-11-24, IFS по прогони от 2024-03-14), околност 3×3 само октомври – април. Дневно дотегляне 04:37 UTC до запълване. Живите прогони след 2026-10-28 архивира airport-nowcast. |
| METAR | airport-nowcast | Решено 06.12.2026 (Илиан), заменя решението от 26.11.2026 за nowcasting-public. airport-nowcast тегли METAR от AWC (`src/fetch/metar.py`, пълният парсер) и ще публикува `obs/metar_latest.json` (последните 3 ч, 5 летища, форматът от `docs/formats/obs_metar.md` в nowcasting-public). Докато това не стане, nowcasting-public продължава да публикува `obs/metar_latest.json`, а airport-nowcast го ползва като резерва. След това nowcasting-public, fogNowcast и fog-model-bulgaria (сега OGIMET) четат от airport-nowcast. Преходът е с отделни PR-и по проектите. |
| METAR: исторически архив от IEM | fogNowcast | Решено 28.11.2026. Клон `archive-metar`, от 2022-01-01, файлове по месец, дневно дотегляне 04:07 UTC. От него четат калибрирането и проверката. LBBG има дупка в IEM 2025-12 … 2026-04. |
| SYNOP | nowcasting-public | `obs/synop_latest.json`, последните 12 ч, 15614, 15655, 15552, 15625, 15530. Най-много 1 заявка на 50 мин. |
| Сателит: H40B, MTG LI | nowcasting-public | |
| Сателит: маска мъгла/нисък стратус (MTG, H40B) | nowcasting-public | Решено 29.11.2026. fogNowcast я ползва като вход и не тегли сателит сам. Още не се публикува. |
| Радар | nowcasting-public | |
| Пътни станции на НТУ | fogNowcast | Най-много 1 заявка на 15 мин. |
| Общ списък на точките | nowcasting-public | Решено 26.11.2026. `static/points.json` (летища по AIP, `SYNOP:<WMO>`). airport-nowcast го чете и не поддържа свой списък. |

## Координати на летищата (AIP, ARP)

| ICAO | lat | lon | elev_m |
|---|---|---|---|
| LBSF | 42.6967 | 23.4114 | 531 |
| LBWN | 43.2322 | 27.8250 | 70 |
| LBBG | 42.5697 | 27.5153 | 41 |
| LBPD | 42.0678 | 24.8508 | 182 |
| LBGO | 43.1514 | 25.7128 | 87 |

airport-nowcast, nowcasting-public (в `AIRPORTS_EXPORT`) и MultiConvect още имат LBSF на 42.6952, 23.4064. fog-model-bulgaria има други височини за LBBG, LBWN и LBPD.
