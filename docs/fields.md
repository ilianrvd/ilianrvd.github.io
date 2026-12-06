# Каталог на полетата по проекти

Кой проект какви полета тегли, откъде, за какъв срок и за какво ги ползва. Целта е да се вижда кое поле вече го има някъде, кое се тегли два пъти и кое един проект има, а друг замества с нещо по-слабо (както `ww` на ICON-EU за мъглата).

Попълнено на 06.12.2026 от кода на `main` във всяко repo (airport-nowcast до PR 65). Където кодът не дава ясен отговор, пише „непроверено“. Собствеността на източниците е в [ownership.md](ownership.md). Този файл описва какво реално се тегли, а не какво е решено.

**Личен проект, не е официален продукт на сертифициран доставчик.** Контакт: Илиан Манафов, ilianm@mail.bg.

Съкращения: т. = точка (най-близката клетка или зададена клетка), окол. = околност около точката, мрежа = поле за цял район. Всички времена са UTC.

## 1. Полета по проект

### airport-nowcast

Пуска се на 30 мин (cron-job.org, :12 и :42). Всичко влиза в `cache/latest_inputs.json` и в архива `archive-YYYY-MM` (входни данни и `table_HHMM.json.gz`). Код: `run_fetch.py`, `config/settings.py`, `src/fetch/`.

| Източник | Полета | Ниво / обхват | Срок | Честота | Ползва се в | Код |
|---|---|---|---|---|---|---|
| ICON-EU, DWD GRIB (нативна мрежа `/weather/nwp/v1/m/`) | `u_10m`, `v_10m`, `vmax_10m`, `t_2m`, `td_2m`, `ww`, `ceiling`, `clcl`, `clct`, `hbas_con`, `htop_con`, `cape_ml`, `lpi_con_max`, `tot_prec`, `rain_gsp`, `snow_gsp`, `rain_con`, `snow_con`; `hsurf`, `fr_land`; `vis` вече не се публикува от DWD (празно) | т. на 5-те летища | от −1 ч до +12 ч | на всеки прогон (3 ч), кеш по прогон | таблица (вятър, T/Td, валеж, TS, таван, облачност, CB/TCU, фаза), архив | `src/fetch/icon_dwd.py`, `icon_native.py` |
| ICON-EU, DWD GRIB | `t`, `relhum`, `fi` на 1000/950/925/900/850/800/700/600 hPa; `u`, `v` на 950/925/900/850/700 hPa | т. | същият | същата | фаза и P(обледяващ), WS (850 hPa, само LBSF), конвективен порив | същият |
| ICON-EU, DWD GRIB | `vis`, `ceiling`, `t_2m`, `td_2m`, `u_10m`, `v_10m`, `vmax_10m`, `ww` | окол. 5×5 клетки (~15 km) | същият | същата | таблица: само `ceiling` (облак до земята = мъгла в околността); останалото само архив (`ww` от PR 65) | `ICON_DWD["nb_fields"]` |
| ICON-EU, DWD GRIB | `qc`, `qi` на моделно ниво 74 (~10 m); изчислени `vis_kunkel`, `vis_sw` | т. и окол. 5×5 (`qc_ml74`, `vis_kunkel`) | същият | същата | само архив, предиктори за етап 2 (PR 62, 63) | `kunkel_vis`, `sw_vis` в `icon_dwd.py` |
| IFS HRES, Open-Meteo (`ecmwf_ifs`) | `temperature_2m`, `dew_point_2m`, `relative_humidity_2m`, вятър 10 m и пориви, `visibility`, `cloud_cover`, `cloud_cover_low`, `weather_code`, `precipitation`, `snowfall` | т. | −3 ч до +14 ч | всяко пускане | таблица (вятър, T/Td, видимост, валеж, облачност, TS), архив | `src/fetch/openmeteo.py` |
| IFS, Open-Meteo | `visibility` | окол. 5×5 (същите клетки като ICON) | същият | всяко пускане | вероятност за видимост („околност“) | `fetch_neighbourhood` |
| GFS, Open-Meteo (`gfs_seamless`) | T/Td 2 m, вятър 10 m и пориви, `cloud_cover_low`, `weather_code`, `precipitation`, `freezing_level_height`, `categorical_freezing_rain`; T, RH, геопотенциал на 1000–700 hPa; вятър на 950–850 hPa | т. | −3 ч до +14 ч | всяко пускане | таблица: валеж (0.2), ниска облачност (0.2), фаза, P(обледяващ), TS; вятър и T с тегло 0; архив | `src/fetch/openmeteo.py` |
| ALADIN CE 2.3 km, Open-Meteo (`chmi_aladin_central_europe_2km`) | T/Td/RH 2 m, вятър и пориви, `visibility`, `cloud_cover`, `cloud_cover_low`, `precipitation`, `rain`, `snowfall`, `showers`, `cape`, `weather_code`; T, RH, геопотенциал 1000–600 hPa; вятър 950–700 hPa | т. | 72 ч | веднъж на прогон (6 ч) | таблица: вятър (0.4), видимост само за LBGO, TS; останалото архив | `src/fetch/aladin.py` |
| ALADIN, Open-Meteo | `visibility`, `wind_speed_10m`, `cloud_cover_low` | окол. 3×3 | 24 ч | веднъж на прогон | само архив | `ALADIN["nb"]` |
| MOSMIX_L, DWD | `VV` (видимост), `VV10` (P < 1000 m), `wwM` (P мъгла за последния час), `TTT`, `Td` | станции 15614, 15552, 15655, 15625 (LBGO няма) | до +90 ч | всяко пускане, издаване на 6 ч | таблица: само `VV` и `VV10`; `wwM`, `TTT`, `Td` само архив; публикува `mosmix.json` | `src/fetch/mosmix.py` |
| METAR, AWC (резерва `obs/metar_latest.json` от nowcasting-public) | всички групи, разчетени | 5-те летища | последните 3 ч | всяко пускане | корекция на всички елементи, колона „Сега“ | `src/fetch/metar.py` |
| SYNOP, OGIMET | вятър, порив, T, Td | 15613 Черни връх | 3 ч | всяко пускане | само архив (фьон, WS, порив) | `src/fetch/synop.py` |
| nowcasting-public `airports.json` | източник, движение, мълнии в 8/16/30 km, dBZ и интензивност по срокове 0–360 мин | 5-те летища | 0–6 ч | всяко пускане | явление 0–6 ч, CB/TCU, конвективен порив, WS | `src/fetch/nowcast.py` |
| fog-model-bulgaria `fog.json` | почасова видимост, T/Td, режим, начало/край, флагове | 5-те летища | 18Z → 06Z | веднъж на нощ | видимост и P(видимост) като коректор | `src/fetch/fog.py` |
| fogNowcast `fog_points.json` | коригирани T/Td/вятър, дефицит, последно наблюдение | 5-те летища | 0–6 ч | всяко пускане | само архив (предиктор, решение 29.11) | `src/fetch/fognowcast.py` |
| MultiConvect `airports.json` | `cat_25`, `lpi_max_25`, `fl_max_25`, `dens_50`, `models_25` | 5-те летища | 0–48 ч | веднъж на прогон | само архив (калибриране на CB/TS) | `src/fetch/multiconvect.py` |
| ICON-EU, Open-Meteo (`icon_eu`, резерва `icon_seamless`), от браузъра | T, RH, вятър на 1000–400 hPa; T/RH 2 m, вятър 10/80/120/180 m, `surface_pressure`, `visibility`, `cloud_cover_low`, `precipitation`, `snowfall`, `freezing_level_height`, пориви, `cape`, `showers` | точки по маршрута | часовете на полета | при отваряне | страница „Прогноза по маршрут“ | `web/route.html` |

Публикува: `table.json`, `index.html`, `route.html`, `mosmix.json`, `manifest.json`.

### nowcasting-public

Пуска се на 10 мин. Код: `run_nowcast.py`, `config/settings.py`, `src/ingest/`.

| Източник | Полета | Обхват | Срок | Ползва се в | Код |
|---|---|---|---|---|---|
| Радар Румъния (композит, HDF) | dBZ | мрежа 1 km | наблюдение на 10 мин | композит, екстраполация (pysteps) | `src/ingest/radar_romania.py` |
| Радари ИАБГ (GCD, STS) | PNG `CAPVXE1` | мрежа | наблюдение | композит (април – октомври) | `src/ingest/radar_iabg.py` |
| RainViewer TR34 (Истанбул) | PNG | мрежа | наблюдение | изключен (`enabled: False`) | `src/ingest/radar_rainviewer.py` |
| EUMETView: H40B | валеж mm/h | мрежа | на 10 мин | попълване в зоната без радар | `src/ingest/eumetview.py` |
| EUMETView: MTG LI AFA | брой светкавици (от цвета на WMS) | мрежа | на 5 мин | мълнии, усилване на ехото, `airports.json` | същият |
| ICON-EU, DWD GRIB | `TOT_PREC`, `RAIN_CON`, `SNOW_CON`, `LPI_CON_MAX`; `U`, `V` на 700 hPa | мрежа над България | −1 ч до +6 ч | фон на бленда, ядра от LPI, проверка на движението | `src/ingest/icon_dwd.py` |
| ICON-EU, DWD GRIB | `U_10M`, `V_10M`, `VMAX_10M`; `U`, `V` на 850 hPa | мрежа | до +6 ч | вятър за таблицата със стартовете на страницата | същият |
| ICON-EU, Open-Meteo | `precipitation` | точка | 7 ч | резерва, ако DWD не отговаря | `src/ingest/icon_eu.py` |
| ALADIN CE, ЧХМИ GRIB (`opendata.chmi.cz`) | часов валеж | мрежа 43–48° N | +60…+150 мин | само сравнение ALADIN ↔ ICON (на час) | `tools/model_compare.py` |
| METAR, AWC | всички съобщения | 5-те летища | 3 ч | статус на страницата, `obs/metar_latest.json` | `src/ingest/metar.py` |
| SYNOP, OGIMET | AAXX секция 1 | 15614, 15655, 15552, 15625, 15530 | 12 ч | `obs/synop_latest.json` | `src/ingest/synop.py` |

Публикува: карта и `embed/`, `embed/data/airports.json`, `obs/metar_latest.json`, `obs/synop_latest.json`, `static/points.json`, `manifest.json`. Сателитната маска за мъгла (`obs/sat_fog_mask.json`) още не се публикува.

### MultiConvect

Код: `run.py`, `tools/`, `downloaders/`. Прогони 00/06/12/18.

| Продукт | Източник | Полета | Обхват | Срок | Код |
|---|---|---|---|---|---|
| Конвективна карта, SIGWX, таблица за секторите, `airports.json` | ICON-EU, DWD GRIB | `LPI_CON_MAX`, `HTOP_CON` | мрежа 40.3–45.1° N, 21.1–31.3° E | 0–48 ч | `downloaders/icon_downloader.py` |
| същите | GFS GRIB (herbie) | `CPRAT` | мрежа | 0–48 ч | `downloaders/gfs_downloader.py` |
| същите | IFS GRIB (herbie) | `cp` (резерва `tp`) | мрежа | 0–48 ч | `downloaders/ifs_downloader.py` |
| `latest_points.json` (26 точки), архив `archive-points`, `fog_fields_icon_eu.npz` за fogNowcast | ICON-EU, DWD GRIB | `t_2m`, `td_2m`, `u_10m`, `v_10m`, `clcl`, `hsurf` | точки и мрежа | f000–f030 | `tools/points_run.py`, `fog_fields.py` |
| Таблица за LBSF (`lbsf_table.json`, .docx) | ICON-EU, DWD GRIB | `t_2m`, `vmax_10m`, `ww` (т. и 3×3), `clcl`, `clcm`, `clch`, `clct`, `cape`, `lpi_con_max`, `h_snow`, `w_snow`, `rho_snow`, `snowlmt`, `tot_prec`, `rain_con`, `rain_gsp`, `snow_con`, `snow_gsp` (`vis` вече няма) | т. LBSF | прогон 00z, f010–f070 | `tools/lbsf_series.py`, `tools/lbsf_table.py` |

В таблицата за LBSF мъглата идва от `ww` 45/48: дял на клетките 3×3 с тегла 4/2/1 (`fog_shares`). `ww` 48 дава обледеняваща мъгла, `ww` 56/57 и 66/67 FZDZ/FZRA, `ww` 95–99 TSRA. MOSMIX не се ползва (`docs/lbsf_table.md`: станцията на НИМХ не е представителна).

`latest_points.json` е само ICON-EU, без GFS и IFS.

### fog-model-bulgaria

Пуска се в 18:15 (cron-job.org). Код: `run_operational.py`, `run_case.py`, `icon_reader.py`.

| Източник | Полета | Обхват | Срок | Ползва се в |
|---|---|---|---|---|
| ICON-EU, Open-Meteo Historical Forecast API (`icon_eu`) | T, RH, геопотенциал, вятър по нива (в Actions 1000, 925, 850, 700, 500 hPa; локално 1000–700 hPa през 25 hPa, `icon_reader.py PRESSURE_LEVELS`); T/Td/RH 2 m, `surface_pressure`, вятър и пориви 10 m, `soil_temperature_0cm`, облачност обща/ниска/средна/висока, `precipitation` | т. на 5-те летища | 15 ч | начален профил и подхранване (nudging) на 1D модела |
| METAR, OGIMET | съобщения | 5-те летища | последните 3 ч | начално състояние и корекция |

Публикува: `docs/data/fog.json` (чете го airport-nowcast), `index.html`, `manifest.json`.

### fogNowcast

Код: `ingest/`, `core/`, `correction/`, `calibration/`, `verification/`.

| Източник | Полета | Обхват | Честота | Ползва се в |
|---|---|---|---|---|
| НТУ (bgtoll.bg) | `station_temp`, `model_temp` и полетата по [obs_ntu.md в fogNowcast](https://github.com/ilianrvd/fogNowcast/blob/main/docs/obs_ntu.md) | пътни станции | на 15 мин | `obs/ntu_*.json`, архив `archive-live` |
| MultiConvect `latest_points.json` | t, td, вятър, `cloud_low_pct` (ICON-EU) | 26 точки, 0–30 ч | на 15 мин (чете) | `fog/fog_points.json` |
| MultiConvect `fog_fields_icon_eu.npz` | `t2m`, `td2m`, `u10`, `v10`, `clcl` | мрежа | на 15 мин (чете) | `fog/fog_polygons.geojson` (картата) |
| nowcasting-public `obs/metar_latest.json` | t, td, вятър | 5-те летища | на 15 мин (чете) | корекция в `fog_points` и `fog_polygons` |
| METAR, IEM | исторически | 5-те летища, от 2022-01-01 | дневно 04:07 | клон `archive-metar`, калибриране, проверка |
| Open-Meteo Historical Forecast и Single Runs (`ecmwf_ifs`, `icon_eu`, `gfs_seamless`) | t, td, rh, вятър, пориви, `visibility`, облачност, валеж, `weather_code` (`wcode`), `cape`, `boundary_layer_height`, `freezing_level_height`, `pressure_msl`, `soil_temperature_0cm`, 925/850 hPa | 5-те летища; окол. 3×3 (`vis_m`, `cc_low`, t, td, rh, вятър) само окт.–апр. | дневно 04:37 | клон `archive-openmeteo` |
| Open-Meteo Historical Forecast (`icon_eu`) | T/Td 2 m, вятър 10 m | станции за корекция | при пускане | `correction/` (модел за корекция по станции) |

## 2. Как се смята летищната таблица (airport-nowcast)

Колони: „Сега“ (последният METAR), после на 30 мин до +6 ч и на 1 ч до +12 ч (`src/process/series.py timeline`). Моделите се интерполират линейно към колоните; поривът не се интерполира (максимум за часа, `gust_at`). Тегла от `WEIGHTS` в `config/settings.py`; при липса на модел теглата се пренормират (`weighted`). Ако METAR е по-стар от 60 мин, няма корекция и всичко е само от моделите (`stale_metar`).

Общата корекция с METAR: E = METAR − модел от последните до 3 METAR-а (≤ 2 ч, тегла 0.8 / 0.15 / 0.05; при SPECI с рязка промяна само последният), и избледнява като E · exp(−t/τ). Ако ICON и IFS едновременно показват смяна на режима (посока > 60° при ≥ 6 kt или скорост > 10 kt за 2 ч), корекцията става 0 оттам нататък (`_regime_reset`).

| Параметър | Входове и тегла | Корекция с METAR | Правила | Код |
|---|---|---|---|---|
| Вятър: посока и скорост | ICON 0.3, IFS 0.3, ALADIN 0.4, GFS 0 (от 13.11). Посока от векторното средно u/v, скорост от средното на скоростите | ΔS и Δθ, τ 2.5 ч; посоката само при METAR ≥ 3 kt | под 3 kt VRB; обръщане по пистата: ако моделите дават компонента по пистата с обратен знак спрямо METAR (≥ 2 kt), корекцията на посоката е 0 оттам нататък (21.11) | `src/process/wind_temp.py compute` |
| Пориви | същите тегла; порив = коригиран вятър + превишение | превишението тръгва от METAR (G − S, без G под 10 kt) и с τ 1.5 ч минава към това на моделите | показва се при ≥ 10 kt над средния, хистерезис 8 kt между съседи. Конвективен порив (опит, 20.11): в първите 2 ч при ехо ≥ 45 dBZ в 3/10 km по nowcast или мълнии в 16 km поривът е ≥ max(25 kt, 0.7 × вятъра на 850 hPa), знак „Н“ | същият, `_conv_gust_fn` |
| WS (срез) | вектор 10 m → 850 hPa от моделите | — | ≥ 20 kt разлика, ≥ 25 kt на 850 hPa и ≥ 5 kt на земята, само LBSF; WS в METAR се задържа 3 ч; конвекция по nowcast | `_ws_models` |
| Температура, Td | ICON 0.5, IFS 0.5, GFS 0 (PR 57, 04.12). ALADIN не участва | ΔT, ΔTd с τ по режим (PR 57): ден 6 ч, нощ 10 ч, тиха ясна нощ 12 ч (≤ 3 kt и без BKN/OVC/VV в METAR); ден и нощ по височината на слънцето | Td ≤ T | `_temp_decay` |
| Видимост: стойност | лог-средно: MOSMIX (`VV`) и IFS по 0.5; ICON няма `vis` от 03.12. LBSF: IFS 2 : MOSMIX 1 (`VIS["base_w"]`, PR 61). LBGO (без MOSMIX): ALADIN и IFS по 0.5 (PR 54). GFS не участва | E в лог-скала, τ 3 ч | валеж → min(стойност, видимост при валеж по тип и интензивност, `precip_vis`); модел за мъгла (fog-model-bulgaria) само в своята област (без валеж, без BKN/OVC < 5000 ft в METAR): изместване +2 ч, рампа ±1 ч, тегло до 0.9 (0.6 за LBWN и LBBG), без часовете DYNAMIC; предпазители `FOG_GUARD` (модел извън следата, без скок от ясно ≥ 9000 m); модел, който в t0 дава мъгла при METAR ≥ 5 km и не-мъглоопасни условия, играе с тегло 0.2 до 6 ч, после до 1 към 12 ч (`contra`) | `src/process/visibility.py compute` |
| P(видимост < 2000 / < 1000 m) | максимум от източниците (не сума): „METAR“ (100 при под прага, τ 3 ч), „MOSMIX“ (`VV10`, само < 1000), „околност“ (дял на клетките 5×5 под прага: IFS `visibility` + ICON `ceiling` < 60 m над терена, само суша с височина ±150 m; ICON `vis` липсва → на практика само IFS), „валеж“ (70), „мъгла“ (50 / 35, × 0.6 при `cf_collapse`, × 0.8 при `borderline`), „река“ (LBGO, 25), „стойност“ (50, ако изчислената видимост е под прага) | вътре в „METAR“ | околността не участва при валеж в колоната (PR 43) и до 6 ч при METAR ≥ 5 km с BKN/OVC на 1000–5000 ft (стратус, PR 45); PR 60 (таван за околност само от IFS) е върнат с PR 61; монотонност P(<1000) ≤ P(<2000); степени ВИС ≥ 60, УМЕР ≥ 30 | същият |
| FG / FZFG / BR в явлението | изчислената видимост и T/Td | — | < 1000 m без валеж → FG (FZFG при T ≤ 0); 1000–5000 m и T−Td ≤ 2 → BR | `visibility.py _consistency` |
| Явление (валеж) 0–6 ч | nowcasting-public `airports.json` (срок ± 15 мин) | METAR с валеж се задържа 1 ч, ако източникът не е радар и показва 0; DZ се задържа 2 ч и при радар | интензивност по `rate_mmh_3km` (WMO), SH при `convective`; предпазител H40B (PR 27–32): при METAR без валеж и без BKN/OVC < 5000 ft слабото ехо (< 2.5 mm/h, не конв. ≥ 35 dBZ) се маха | `src/process/phenomenon.py` |
| Явление след nowcast (или без него) | часов валеж: ICON 0.4, IFS 0.4, GFS 0.2 (ICON от разликата на `tot_prec`) | — | SH при дял на конвективния валеж в ICON > 0.5 | същият |
| TS / VCTS | 0–30 мин: мълнии в 8 km (TS) или 16 km (VCTS) от nowcast; после `ww` 95–99 на ICON и `weather_code` 95–99 на IFS/GFS/ALADIN, поне 2 модела | — | TS в колоната → CB | същият |
| Фаза (SN, RASN, RA, FZRA) | интеграл на мокрия термометър (IMPROVER) от профила на ICON и GFS, T долу коригирана с METAR (до 0 на 300 m) | чрез T/Td | < 90 °C·m SN, 90–202.5 RASN, > 202.5 RA, T2m ≤ 0 и I ≥ 90 → FZRA; ICON основен, ICON SN и GFS RA → RASN; FZRA от който и да е. Показва се само при валеж. Сняг: интензитет по водно съдържание < 1.0 / 1.0–2.5 / > 2.5 mm/h (PR 37) | `src/process/phase.py`, `phase_cols.py` |
| P(обледяващ валеж) | ICON FZRA 50, + GFS FZRA 20 (само GFS 30), IFS T2m ≤ 0 +10, T в −0.5…+0.5 → 30–50, слаб топъл слой (Tw < 2) −20 | METAR с FZRA/FZDZ → 90, τ 2 ч | максимум за ±1 ч, само при валеж | `phase_cols.py _p_icing` |
| Таван | ICON `ceiling` (над морето, `CEILING_REF = "msl"`, минус `hsurf`), медиана от 3 стъпки | E в лог-скала, τ 3 ч (6 ч, ако ICON сваля `clcl` с > 50 % за 2 ч, а METAR е BKN/OVC < 5000 ft); всичко ≥ 6000 ft е „няма нисък таван“ | ≥ 5000 ft → „висока“; при FG/FZFG → VV | `src/process/cloud.py` |
| Ниска облачност (FEW…OVC) | `clcl` ICON 0.4, `cloud_cover_low` IFS 0.4, GFS 0.2 | количество от METAR под 5000 ft → %, τ 3 ч | < 6 % нищо, < 31 FEW, < 56 SCT, < 94 BKN, иначе OVC | същият |
| P(таван < 1500 ft), P(< 200 ft) | коригираният и суровият таван на ICON; за < 200 ft и P(видимост < 1000) | — | изглаждане ±1 ч, монотонност | същият |
| CB / TCU | 0–6 ч nowcast (конвективно ехо, мълнии); после ICON `hbas_con`, `htop_con`, `cape_ml` | — | основа < 5000 ft и връх > 6 km и CAPE > 500 → CB; връх 3–6 km → TCU | същият |

## 3. Дублиране и пропуснати възможности

### Пропуснати възможности

1. **`ww` на ICON-EU за мъглата.** MultiConvect го ползва в таблицата за LBSF (дял на клетките 3×3 с `ww` 45/48, тегла 4/2/1, отделно `ww` 48 за обледеняваща мъгла). airport-nowcast тегли `ww` в точката от началото и в околността 5×5 от PR 65, но таблицата го чете само за TS (95–99). В P(видимост) и в стойността `ww` не участва. ICON `vis` липсва от 03.12, затова това е единственият пряк сигнал за мъгла от ICON в таблицата.

   Проверка 29.10–06.12.2026 (архив на airport-nowcast, METAR от `archive-metar`, срокове +3…+14 ч от прогона, събитие = видимост < 1000 m на кръгъл час):

   | Летище | `ww` 45/48 в точката: POD / FAR / CSI | ICON `vis` < 1000 m (до 30.11) | Таблицата P(<1000) ≥ 30, +3…+12 ч |
   |---|---|---|---|
   | LBSF | 0.61 / 0.67 / 0.27 | 0.05 / 0.94 / 0.03 | 0.47 / 0.73 / 0.21 |
   | LBGO | 0.44 / 0.75 / 0.19 | 0.03 / 0.98 / 0.01 | 0.34 / 0.83 / 0.13 |
   | LBPD | 0.86 / 0.91 / 0.09 | 0.79 / 0.90 / 0.09 | 0.87 / 0.93 / 0.07 |
   | LBWN, LBBG | няма случаи с < 1000 m | | |

   Една есен, малко отделни случаи, а таблицата се е променяла през периода. Околността на `ww` има архив само от 06.12.
2. **`weather_code` на IFS, GFS и ALADIN (Open-Meteo).** airport-nowcast го тегли за трите модела, но го ползва само за TS. Дали Open-Meteo дава код 45/48 за тези модели: непроверено.
3. **MOSMIX `wwM` (P мъгла за последния час), `TTT`, `Td`.** airport-nowcast ги тегли и пише в `mosmix.json`, но таблицата ползва само `VV` и `VV10`.
4. **fogNowcast няма `ww` на ICON.** `latest_points.json` и `fog_fields_icon_eu.npz` от MultiConvect носят само t, td, вятър и `clcl`, макар MultiConvect вече да тегли `ww` за таблицата за LBSF (друг прогон и срок).
5. **ICON `qc`, `vis_kunkel`, `vis_sw`, околност T/Td/вятър и `ww`** в airport-nowcast са само архив за етап 2. Това е решено (06.12), записано тук само за пълнота.

### Двойно теглене

1. **ICON-EU от DWD се тегли отделно в три проекта**, всеки с общия модул `icon_native.py`, но със свое сваляне:
   - airport-nowcast: 5 точки и околност, 19 полета на земята, профил, ниво 74, −1…+12 ч, на всеки прогон (3 ч);
   - nowcasting-public: мрежа, `TOT_PREC`, `RAIN_CON`, `SNOW_CON`, `LPI_CON_MAX`, вятър 10 m, `VMAX_10M`, вятър 700/850 hPa, до +6 ч;
   - MultiConvect: мрежа `LPI_CON_MAX`, `HTOP_CON` 0–48 ч; `t_2m`, `td_2m`, `u_10m`, `v_10m`, `clcl` f000–f030; 20 полета за LBSF f010–f070.

   Едни и същи файлове се свалят повече от веднъж: `lpi_con_max` (и трите), `tot_prec`, `rain_con`, `snow_con`, `u_10m`, `v_10m`, `vmax_10m` (airport-nowcast и nowcasting-public, и MultiConvect за LBSF), `t_2m`, `td_2m`, `clcl` (airport-nowcast и MultiConvect). Районите и сроковете се различават, затова един общ кеш би изисквал общ формат. ownership.md записва airport-nowcast като собственик, но само модулът е общ.
2. **METAR на живо се тегли на три места:** airport-nowcast (AWC), nowcasting-public (AWC) и fog-model-bulgaria (OGIMET). На 06.12.2026 Илиан реши собственикът да е airport-nowcast (ownership.md); останалите минават към неговия `obs/metar_latest.json` с отделни PR-и.
3. **ICON-EU от Open-Meteo** се тегли от fog-model-bulgaria (профили, собственик), airport-nowcast (`route.html`, от браузъра), nowcasting-public (резерва за валежа) и fogNowcast (архив и корекция). Това са различни продукти и срокове, затова не е проблем, но е записано.

### Разминавания с ownership.md

Трите разминавания, намерени на 06.12.2026, са поправени в ownership.md в същия PR (по думата на Илиан): `latest_points.json` е само ICON-EU; MultiConvect не чете `mosmix.json`; airport-nowcast не тегли ICON от Open-Meteo.
