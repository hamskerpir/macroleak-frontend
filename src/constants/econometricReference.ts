export interface EconometricModelPassport {
  id: string
  code: string
  name: string
  family: string
  h0: string
  h1: string
  nMin: string
  boundsAndSpec: string
  interpretationRule: string
  playbooks: string[]
}

export interface EconometricAntiPatternGuard {
  id: string
  code: string
  title: string
  statisticalFailure: string
  macroleakGuard: string
}

export const ECONOMETRIC_MODEL_PASSPORTS: readonly EconometricModelPassport[] = [
  {
    id: 'adf_kpss_joint',
    code: 'STAT-01',
    name: 'ADF vs. KPSS Joint Stationarity Matrix',
    family: 'Unit Root & Integration Order',
    h0: 'ADF H₀: unit root I(1) (γ = 0)  |  KPSS H₀: level/trend stationary I(0) (σ²_u = 0)',
    h1: 'ADF H₁: stationary I(0) (γ < 0)  |  KPSS H₁: unit root non-stationary (σ²_u > 0)',
    nMin: 'N ≥ 20',
    boundsAndSpec:
      'Inverted H₀ pair; KPSS table interpolation strictly bounded to [0.01, 0.10] (reported as ≤0.01 or ≥0.10 at boundary)',
    interpretationRule:
      'ADF p < 0.05 & KPSS p ≥ 0.05 ⇒ I(0); ADF p ≥ 0.05 & KPSS p < 0.05 ⇒ I(1); both reject ⇒ Trend I(0) or break; neither rejects ⇒ low-power / inconclusive.',
    playbooks: ['M0–M12'],
  },
  {
    id: 'zivot_andrews',
    code: 'STAT-02',
    name: 'Zivot-Andrews Endogenous Break Unit Root',
    family: 'Structural Break Unit Root',
    h0: 'H₀: unit root drift process without endogenous structural break',
    h1: 'H₁: level-stationary process with one endogenous intercept shift (regression="c") at τ̂ ∈ [0.15T, 0.85T]',
    nMin: 'N ≥ 20',
    boundsAndSpec:
      'regression="c" (endogenous level intercept shift); 15% endpoint trimming; sequential inf-t_α search across candidate break dates (N_MIN_UNIT = 20)',
    interpretationRule:
      'When ZA p < 0.05 on an apparent I(1) series, classifies as regime-break stationary rather than pure random walk and records break date τ̂.',
    playbooks: ['M0–M12'],
  },
  {
    id: 'stl_levene',
    code: 'STAT-03',
    name: 'STL Decomposition + Brown-Forsythe / Levene Variance Test',
    family: 'Seasonality & Heteroscedasticity',
    h0: 'H₀: equal innovation variance (σ²₁ = σ²₂) across k = 2 chronological halves of first differences Δy_t',
    h1: 'H₁: regime heteroscedasticity (time-varying volatility / scale drift across halves of Δy_t)',
    nMin: 'N ≥ max(20, 2·period + 4) (20 Q / 28 M / 108 W)',
    boundsAndSpec:
      'STL seasonal strength F_S = max(0, 1 − Var(R_t) / Var(S_t + R_t)) ∈ [0, 1]; Brown-Forsythe / median Levene test on Δy_t split into k = 2 halves',
    interpretationRule:
      'F_S > 0.40 triggers STL seasonal adjustment / flags material seasonality; Levene p < 0.05 on Δy_t halves warns against constant-variance Gaussian bands and recommends log/EWMA scaling.',
    playbooks: ['M0–M12'],
  },
  {
    id: 'cusum_pelt_l2',
    code: 'STAT-04',
    name: 'OLS CUSUM & Penalized PELT L2 Segmentation',
    family: 'Parameter Stability & Changepoints',
    h0: 'H₀: structural parameter constancy β_t = β₀ ∀t ∈ [1, T]',
    h1: 'H₁: piecewise mean/parameter shifts at break set {τ₁, …, τ_m}',
    nMin: 'N ≥ 20 (OLS CUSUM) / N ≥ 24 (PELT L2)',
    boundsAndSpec:
      'PELT L2 penalty 2.5 · ln(T) after regime-exact pre-transformation: I(0) level, TSP linearly detrended residual, I(1) Δy_t, I(2) Δ²y_t',
    interpretationRule:
      'CUSUM p < 0.05 confirms parameter instability; PELT L2 locates exact break periods on stationary series/increments without random-walk false positives.',
    playbooks: ['M0–M12'],
  },
  {
    id: 'hamilton_filter',
    code: 'FILT-01',
    name: 'Hamilton (2018) Causal Regression Cycle Filter',
    family: 'Output Gap & Detrending',
    h0: 'One-sided projection y_{t+h} = β₀ + Σ_{j=0}^{p−1} β_{j+1} y_{t−j} + v_{t+h}',
    h1: 'Cyclical gap v̂_{t+h} captures business-cycle deviation at horizon h without future data',
    nMin: 'Core N ≥ 36 (M6 adaptive fallback: N ≥ 15 Q / 48 M / 7 A)',
    boundsAndSpec:
      'Core analytics N ≥ 36: Quarterly h = 8, p = 4; Monthly h = 24, p = 12 at N ≥ 60 (or h = 8, p = 4 for 36 ≤ N < 60); M6 short-sample adaptive fallback (N ≥ 15 Q / 48 M / 7 A)',
    interpretationRule:
      'Replaces two-sided Hodrick-Prescott filter so real-time output-gap endpoints never revise retroactively or invent spurious cycles.',
    playbooks: ['M6', 'M9'],
  },
  {
    id: 'markov_switching_ar1',
    code: 'REGM-01',
    name: '2-Regime Markov Switching AR(1)',
    family: 'Non-Linear Business Cycle Regimes',
    h0: 'Single linear Gaussian AR(1) regime (μ₀ = μ₁)',
    h1: '2 latent regimes s_t ∈ {Expansion, Contraction} with transition probabilities P_{ij} = Pr(s_t = j | s_{t−1} = i)',
    nMin: 'N ≥ 18',
    boundsAndSpec:
      'Switching regime intercept μ_{s_t} with homoskedastic variance and common AR(1) slope (switching_variance=False, switching_ar=False); Kim smoothed probabilities ∈ [0, 1]',
    interpretationRule:
      'Homoskedastic specification intentionally prevents single-period variance collapse on extreme crisis spikes (e.g. COVID-19 2020-Q2); Pr(Contraction | F_T) ≥ 0.50 flags recessionary regime.',
    playbooks: ['M7'],
  },
  {
    id: 'bivariate_var_irf',
    code: 'DYNM-01',
    name: 'Bivariate VAR(p) Orthogonalized Impulse Response',
    family: 'Dynamic Shock Transmission',
    h0: 'H₀: zero dynamic response ∂E[y_{t+h}] / ∂ε_{x,t} = 0 across h = 0 … 12',
    h1: 'H₁: significant orthogonalized shock pass-through outside 95% asymptotic confidence bands (±1.96·SE)',
    nMin: 'N ≥ 18 (differenced sample)',
    boundsAndSpec:
      'AIC lag selection over p ∈ [1, 6] with seasonal dummies; companion-matrix eigenvalue stability check max|λ| < 1; 95% asymptotic orthogonalized IRF bands (±1.96·SE) over 12 horizons',
    interpretationRule:
      'Quantifies pipeline price pass-through (e.g. 1σ PPI shock → HICP trajectory over 12 horizons) strictly on stationary differenced transforms.',
    playbooks: ['M2'],
  },
  {
    id: 'svar_identifications',
    code: 'DYNM-02',
    name: 'SVAR (Cholesky / Blanchard-Quah / Sign / Proxy-IV)',
    family: 'Structural Shock Identification & Historical Decomposition',
    h0: 'H₀: zero structural impulse response Θ_h = 0 and zero shock FEVD contribution across h = 0 … H',
    h1: 'H₁: identified structural shocks (B₀⁻¹u_t) drive non-zero dynamic IRFs outside Wild Bootstrap bands',
    nMin: 'T ≥ 20 aligned obs (K ≥ 2)',
    boundsAndSpec:
      '4 schemes: recursive Cholesky, Blanchard-Quah (1989) zero long-run cumulative restriction, Rubio-Ramírez-Waggoner-Zha (2010) Haar-QR sign restrictions with Fry-Pagan median target, and Stock-Watson / Mertens-Ravn Proxy-IV (HC1/HAC first-stage F weak-IV diagnostic); Gonçalves-Kilian (2004) recursive Wild Bootstrap (50/68/90/95% bands), exact FEVD & Historical Decomposition',
    interpretationRule:
      'Requires companion root modulus max|λ| < 1; flags weak external instruments when Proxy-IV first-stage F < 10 and decomposes realized series into baseline + exact structural shock paths.',
    playbooks: ['M2', 'SVAR'],
  },
  {
    id: 'jorda_local_projections',
    code: 'DYNM-03',
    name: 'Jordà Local Projections (LP-IRF & State-Dependent)',
    family: 'Distribution-Free & Regime-Conditional Impulse Responses',
    h0: 'H₀: linear LP β_h = 0  |  State-Dependent H₀: β_{h,high} − β_{h,low} = 0 at horizon h',
    h1: 'H₁: significant horizon-h direct response β_h ≠ 0 or asymmetric regime multiplier under lagged F(z_{t−1})',
    nMin: 'N_eff ≥ max(18, k + 4) per horizon',
    boundsAndSpec:
      'Horizon-by-horizon regressions (level or cumulative) with Newey-West Bartlett HAC bandwidth L ≥ h + 1 (capped at ⌊N_eff/3⌋) for multi-step MA(h−1) errors; Auerbach-Gorodnichenko (2012) / Ramey-Zubairy (2018) logistic or binary state transition strictly lagged z_{t−1} (zero look-ahead) with HAC Wald regime-difference p-values',
    interpretationRule:
      'Avoids compounding VAR misspecification at medium horizons (selectable in M2 alongside Cholesky VAR); state-dependent Wald p < 0.05 confirms slack vs. overheating asymmetry.',
    playbooks: ['M2', 'M6', 'M9'],
  },
  {
    id: 'glp_minnesota_bvar',
    code: 'BVAR-01',
    name: 'GLP Minnesota BVAR (NIW Fan Charts)',
    family: 'Empirical Bayes Multivariate Forecasting & Density Fans',
    h0: 'Prior shrinkage baseline: stationary I(0) own-lag δ_i = 0 vs. persistent I(1) random-walk prior δ_i = 1',
    h1: 'Data-optimal NIW posterior predictive distribution p(Y_{T+1:T+H} | Y) maximizing marginal data density ln p(Y | λ₁)',
    nMin: 'T ≥ max(16, lags + K + 4) (K ≥ 2)',
    boundsAndSpec:
      'Giannone-Lenza-Primiceri (2015) closed-form marginal likelihood grid optimization λ₁ ∈ [0.02, 2.0] with auto-assessed δ_i ∈ {0, 1}, optional sum-of-coefficients (μ) and co-persistence (θ) dummies; conjugate IW–Matrix-Normal posterior draws filtered for companion stability (< 1.005) emitting 50% / 80% / 95% fan quantiles',
    interpretationRule:
      'Shrinks high-dimensional VAR variance without ad-hoc hyperparameter tuning and produces calibrated out-of-sample 50/80/95% predictive density fan charts and Bayesian Cholesky IRFs.',
    playbooks: ['BVAR', 'M0–M12'],
  },
  {
    id: 'engle_granger_ecm',
    code: 'COINT-01',
    name: 'Engle-Granger / Johansen Error-Correction (ECM)',
    family: 'Long-Run Equilibrium & Cointegration',
    h0: 'H₀: no cointegration — equilibrium residual ê_t = y_t − β̂x_t has a unit root I(1)',
    h1: 'H₁: cointegrated I(1) pair — ê_t ~ I(0) with error-correction speed α < 0',
    nMin: 'Core N ≥ 45, DoF ≥ 25 (M5 check: N ≥ 30, p < 0.10)',
    boundsAndSpec:
      'Core cointegration_ecm skill requires N ≥ 45 (DoF ≥ 25) under MacKinnon critical values; M5 housing-wage equilibrium check allows N ≥ 30 at p < 0.10',
    interpretationRule:
      'Cointegration residual Z-score > +1.5σ on a confirmed cointegrated I(1) pair indicates fundamental valuation stretch (e.g. ln HPI vs. ln Wage) subject to mean reversion.',
    playbooks: ['M5'],
  },
  {
    id: 'granger_fdr_ccf',
    code: 'LEAD-01',
    name: 'Granger Causality (BH-FDR) & Prewhitened CCF',
    family: 'Lead-Lag & Predictive Precedence',
    h0: 'H₀: lagged X coefficients jointly zero in Y equation (F-test across lags 1 … L)',
    h1: 'H₁: X Granger-causes Y after Benjamini-Hochberg FDR control (q ≤ 0.05)',
    nMin: 'N ≥ 30 (Granger BH-FDR) / N ≥ 24 (Prewhitened CCF)',
    boundsAndSpec:
      'Box-Jenkins prewhitening fits a common AR(p) filter (selected by BIC on x_t) applied to both series; CCF bounds use Bartlett’s variance formula ±1.96√((1 + 2Σ ρ_{u,j}ρ_{v,j}) / (N − |k|)); BH-FDR q-values',
    interpretationRule:
      'Accepts lead-lag relationship only when FDR-adjusted q ≤ 0.05 and prewhitened CCF breaches Bartlett bounds at positive lead lag k > 0.',
    playbooks: ['M2', 'M5', 'M11'],
  },
  {
    id: 'newey_west_hac',
    code: 'REGR-01',
    name: 'Newey-West HAC OLS + Ljung-Box & ARCH-LM',
    family: 'Autocorrelation-Robust Inference',
    h0: 'H₀: slope β = 0; Ljung-Box H₀: zero serial correlation; ARCH-LM H₀: no ARCH effects',
    h1: 'H₁: β ≠ 0 under Bartlett-kernel HAC covariance Ω̂_HAC with bounded lag truncation L = min(hac_lags, ⌊(N − 4)/4⌋)',
    nMin: 'N ≥ 20',
    boundsAndSpec:
      'Bounded Bartlett-kernel lag truncation L = min(hac_lags, ⌊(N − 4)/4⌋) (hac_lags = 3..4) preventing small-sample HAC covariance singularity; paired with Ljung-Box & ARCH-LM checks',
    interpretationRule:
      'Prevents understated standard errors and singular small-sample HAC matrices in overlapping macro regressions and fiscal crowding-out slopes.',
    playbooks: ['M9', 'M12'],
  },
  {
    id: 'robust_mad_zscore',
    code: 'NORM-01',
    name: '10Y Trailing Robust Median / MAD Z-Score',
    family: 'Cross-Country Regime Standardization',
    h0: 'Neutral historical regime: Z_t = (x_t − median_{10Y}) / (1.4826 · MAD_{10Y}) ≈ 0',
    h1: 'Tail regime dislocation: |Z_t| ≥ 1.5σ (watch) or |Z_t| ≥ 2.0σ (acute stress)',
    nMin: 'N ≥ 20 (Q) / 60 (M) / 10 (A)',
    boundsAndSpec:
      '1.4826 Gaussian consistency factor; includes is_flat_window zero-MAD ZIRP/peg guard and [−3.5σ, +3.5σ] display clamp',
    interpretationRule:
      'Resists COVID/GFC single-quarter outliers that corrupt mean/SD Z-scores; stamps FLAT when MAD collapses under pegged/ZIRP regimes.',
    playbooks: ['M0', 'M7'],
  },
  {
    id: 'bai_perron_cusumsq_gh',
    code: 'STRB-01',
    name: 'Bai-Perron / CUSUMSQ / Gregory-Hansen Structural Breaks',
    family: 'Multiple Regime Breaks, Variance Stability & Shift Cointegration',
    h0: 'Bai-Perron / Chow H₀: parameter constancy  |  CUSUMSQ H₀: constant innovation variance  |  Gregory-Hansen H₀: no cointegration',
    h1: 'H₁: m global-SSR structural breaks, recursive variance drift outside ±c_α bounds, or regime-shift cointegration (C, C/T, C/S)',
    nMin: 'N ≥ 24 (Bai-Perron / CUSUMSQ) / N ≥ 30 (Gregory-Hansen)',
    boundsAndSpec:
      'Bai & Perron (1998, 2003) dynamic-programming global SSR minimization with BIC/LWZ break-count selection and 15% trimming; Brown-Durbin-Evans (1975) recursive CUSUMSQ Kolmogorov bands; Gregory & Hansen (1996) inf-ADF* cointegration under level (C), trend (C/T), and full regime-slope shift (C/S)',
    interpretationRule:
      'Separates mean/slope regime breaks (Bai-Perron & HAC Chow) from volatility breaks (CUSUMSQ) and rescues long-run cointegrating equilibria across policy/crisis shifts where static Engle-Granger fails.',
    playbooks: ['M5', 'M6', 'M9', 'M0–M12'],
  },
  {
    id: 'toda_yamamoto_romano_wolf',
    code: 'HYPO-01',
    name: 'Toda-Yamamoto & Romano-Wolf Multiple Testing',
    family: 'Mixed-Integration Causality, Forecast Evaluation & Step-Down FWER',
    h0: 'Toda-Yamamoto H₀: β₁ = … = β_p = 0 in VAR(p + d_max)  |  Multiple-Testing H₀_j: θ_j = 0 across M hypotheses',
    h1: 'H₁: valid χ²(p) Granger precedence across I(0)/I(1)/I(2) levels & correlation-preserving FWER-controlled discoveries',
    nMin: 'N ≥ 25 (Toda-Yamamoto) / B ≥ 500 draws (Romano-Wolf)',
    boundsAndSpec:
      'Toda & Yamamoto (1995) lag-augmented VAR(p + d_max) MWALD χ²(p) test on first p lags (avoiding unit-root pre-test bias); Romano & Wolf (2005, 2016) studentized step-down max-|t| block-bootstrap FWER alongside Holm-Bonferroni, BH-FDR, and Harvey-Leybourne-Newbold Diebold-Mariano / Giacomini-White forecast tests',
    interpretationRule:
      'Enables valid causality testing even under mixed integration or uncertain cointegration, while Romano-Wolf step-down max-|t| controls family-wise Type I error without Bonferroni power loss on correlated macro panels.',
    playbooks: ['M0', 'M2', 'M5', 'M11'],
  },
  {
    id: 'panel_fe_twfe_did_cgm_dk',
    code: 'PANL-01',
    name: 'Panel FE/TWFE/RE/DiD + CGM Wild Cluster & Driscoll-Kraay',
    family: 'Cross-Country Panel Econometrics & Spatial-Robust Inference',
    h0: 'H₀: β = 0 across sovereign-time panel (i = 1…N, t = 1…T)  |  Hausman H₀: Cov(α_i, X_{it}) = 0',
    h1: 'H₁: β ≠ 0 under entity/two-way fixed effects, Mundlak-correlated RE, or staggered treatment DiD',
    nMin: 'N · T ≥ 30 (G ≥ 10 clusters for asymptotic CRVE; G < 10 routes to Wild Cluster Bootstrap)',
    boundsAndSpec:
      'Within-entity FE, Two-Way FE (entity + period demeaning), Random Effects, Pooled OLS, and Difference-in-Differences; Driscoll & Kraay (1998) Newey-West spatial-autocorrelation covariance for cross-sectionally dependent macro panels and Cameron-Gelbach-Miller (2008) Rademacher/Webb 6-point Wild Cluster Bootstrap when sovereign cluster count G < 12',
    interpretationRule:
      'Controls unobserved sovereign heterogeneity and common global shocks; automatically warns against downward-biased asymptotic cluster SEs on small regional baskets (e.g. CEE G = 4) and switches inference to Wild Cluster Bootstrap or Driscoll-Kraay.',
    playbooks: ['Models Lab', 'Countries', 'M0', 'M8', 'M12'],
  },
  {
    id: 'pesaran_cd_cips_panel_unit_root',
    code: 'PANL-02',
    name: 'Pesaran CD & 2nd-Gen CIPS',
    family: 'Cross-Sectional Dependence & Second-Generation Panel Unit Roots',
    h0: 'Pesaran CD H₀: E[u_{it}u_{jt}] = 0 (cross-sectional independence)  |  CIPS H₀: homogeneous panel unit root β_i = 0 ∀i',
    h1: 'Pesaran CD H₁: pervasive common-factor correlation ρ_{ij} ≠ 0  |  CIPS H₁: heterogeneous stationary subset β_i < 0',
    nMin: 'N ≥ 4 sovereigns, T ≥ 20 periods',
    boundsAndSpec:
      'Pesaran (2004, 2015) pairwise residual correlation CD ~ N(0, 1) diagnostic gating 1st-gen Im-Pesaran-Shin (2003) IPS W_{t-bar} vs. 2nd-gen Pesaran (2007) Cross-Sectionally Augmented IPS (CIPS) filtering unobserved common factors via cross-sectional averages ȳ_t and Δȳ_t; paired with Pedroni / Kao panel cointegration',
    interpretationRule:
      'When Pesaran CD rejects independence (p < 0.05 — typical across Euro Area / CEE inflation and yield panels), 1st-gen IPS suffers severe size distortion and inference must rely on 2nd-gen CIPS.',
    playbooks: ['Hypothesis Lab', 'Models Lab', 'M0'],
  },
  {
    id: 'kalman_mixed_freq_dfm_nowcast',
    code: 'NOWC-01',
    name: 'Kalman Mixed-Frequency DFM + Mariano-Murasawa & Bańbura-Modugno News',
    family: 'State-Space Mixed-Frequency Nowcasting & Real-Time News Decomposition',
    h0: 'Prior vintage forecast E[y_T | Ω_{old}] unchanged by newly released ragged-edge indicator observations',
    h1: 'Kalman gain weight κ_j updates latent factor f_t = A f_{t−1} + η_t and target GDP nowcast by κ_j · (x_{j,t}^{new} − E[x_{j,t} | Ω_{old}])',
    nMin: 'T_M ≥ 36 monthly periods (K ≥ 3 indicators across M/Q ragged edge)',
    boundsAndSpec:
      'EM / Quasi-Maximum-Likelihood Dynamic Factor Model on ragged-edge monthly + quarterly macro panels using Mariano & Murasawa (2003) exact quarterly triangular moving-average aggregation (1/3, 2/3, 1, 2/3, 1/3) and Bańbura & Modugno (2014) exact Kalman-gain news waterfall decomposition',
    interpretationRule:
      'Bridges publication lags between monthly hard/soft releases (IP, retail, PMI, unemployment) and quarterly GDP without discarding ragged-edge tails, attributing every basis-point nowcast revision to exact indicator surprises.',
    playbooks: ['Models Lab', 'M7'],
  },
  {
    id: 'mankiw_shapiro_aruoba_vintages',
    code: 'VINT-01',
    name: 'Mankiw-Shapiro / Aruoba Vintage News-vs-Noise',
    family: 'Real-Time Data Revision Triangles & Rational Forecast Efficiency',
    h0: 'Noise H₀: Cov(r_t, y_t^{init}) = 0 (β_{noise} = 0)  |  News H₀: Cov(r_t, y_t^{final}) = 0 (β_{news} = 0), where r_t = y_t^{final} − y_t^{init}',
    h1: 'Noise H₁: revisions correct initial measurement error (β_{noise} < 0)  |  News H₁: agencies release optimal rational forecasts updated by new information (β_{news} > 0)',
    nMin: 'V ≥ 2 distinct S3 Parquet vintage snapshots (T ≥ 12 overlapping reference periods)',
    boundsAndSpec:
      'Mankiw & Shapiro (1986) and Aruoba (2008) Newey-West HAC regressions of total revision r_t on initial release y_t^{init} vs. final release y_t^{final}, paired with Mean Bias, Mean Absolute Revision (MAR), RMSR, and SHA-256 deduplicated S3 Parquet revision triangles (`CACHE_SAVE_VINTAGES=1`)',
    interpretationRule:
      'Classifies statistical agency revisions into efficient News (unpredictable from initial print; safe for real-time reaction functions) vs. predictable Measurement Noise (filterable via state-space signal extraction).',
    playbooks: ['Hypothesis Lab', 'Ops'],
  },
]

export const ECONOMETRIC_ANTIPATTERN_GUARDS: readonly EconometricAntiPatternGuard[] = [
  {
    id: 'spurious_i1_regression',
    code: 'GUARD-01',
    title: 'Granger-Newbold Spurious I(1) Regression',
    statisticalFailure:
      'Regressing two independent non-stationary I(1) levels (e.g. nominal GDP on public debt stock) produces R² → 0.95 and t-stats > 10 purely from shared drift/random-walk variance.',
    macroleakGuard:
      'Joint ADF + KPSS stationarity gate runs before every OLS / VAR skill, forcing Δ, YoY%, or log-diff transformations unless Engle-Granger cointegration is statistically confirmed.',
  },
  {
    id: 'perron_break_unit_root',
    code: 'GUARD-02',
    title: 'Perron Unit-Root Under Structural Break',
    statisticalFailure:
      'Standard ADF loses power and falsely classifies a stationary series as I(1) when a single policy regime shift, tax reform, or crisis step-change shifts the deterministic mean.',
    macroleakGuard:
      'Every series rejecting I(0) in standard ADF/KPSS is cross-checked with Zivot-Andrews endogenous-break unit-root testing (zivot_andrews_pvalue) and structural break timestamps.',
  },
  {
    id: 'false_breaks_i1_i2',
    code: 'GUARD-03',
    title: 'False Breaks on Un-Differenced I(1) / I(2)',
    statisticalFailure:
      'Applying mean-shift changepoint detectors (PELT L2 or CUSUM) directly to cumulative I(1) random walks or I(2) price indices hallucinates staircase structural breaks every few periods.',
    macroleakGuard:
      'Regime-exact pre-transformation routes I(0) → level, TSP → linearly detrended residual, I(1) → Δy_t, and I(2) → Δ²y_t before running OLS CUSUM and 2.5·ln(T) PELT L2 segmentation.',
  },
  {
    id: 'log_yoy_signed_bounded',
    code: 'GUARD-04',
    title: 'Log / YoY% on Signed Flows or Bounded Rates',
    statisticalFailure:
      'Computing ln(x_t), YoY %, or Rebase = 100 on net lending (% GDP), current-account balances, output gaps, or negative policy rates causes NaN gaps, sign inversions, and near-zero explosions.',
    macroleakGuard:
      'Series nature classifier (signed_flow, bounded_or_rate, rate_pct) restricts transforms to level / pp / bp differences and disables Rebase to 100 in both backend and UI.',
  },
  {
    id: 'zirp_zero_mad_spike',
    code: 'GUARD-05',
    title: 'ZIRP Zero-MAD Division Spike',
    statisticalFailure:
      'When a policy rate or pegged exchange rate sits unchanged for >50% of a trailing window, MAD equals 0 — making a routine 25 bp hike explode to ∞ or +80σ (or masking a genuine regime liftoff if clamped to flat unconditionally).',
    macroleakGuard:
      'Two-branch ZIRP guard: when MAD == 0 / is_flat_window AND the current observation remains on the peg (|x_t − med_W| ≤ ε), emits 0.00σ [FLAT]; when a regime liftoff breaks away from the peg (|x_t − med_W| > ε), scales against a non-zero-breakdown robust dispersion floor (IQR / MeanAD / full-sample MAD) rather than exploding on tiny std or masking the breakout as flat.',
  },
  {
    id: 'autocorrelated_ccf',
    code: 'GUARD-06',
    title: 'Autocorrelated Cross-Correlation Hallucination',
    statisticalFailure:
      'Sample cross-correlations between two high-persistence AR(1) macro series breach naive ±1.96/√T bands across nearly all lags even when the two series are completely independent.',
    macroleakGuard:
      'Box-Jenkins prewhitening fits a common BIC-selected AR(p) filter on x_t applied to both series, evaluates CCF against Bartlett variance bounds ±1.96√((1 + 2Σ ρ_{u,j}ρ_{v,j}) / (N − |k|)), and pairs with BH-FDR Granger F-tests.',
  },
  {
    id: 'lookahead_forecast_leakage',
    code: 'GUARD-07',
    title: 'Look-Ahead Backfill / Future Forecast Leakage',
    statisticalFailure:
      'Two-sided HP filters leak future recessions backward into historical gap estimates, while un-separated IMF WEO / UN WPP projection tails masquerade as realized outturns.',
    macroleakGuard:
      'Uses strictly one-sided Hamilton (2018) filtering, marks forecast_start with shaded FACT / FORECAST chart boundaries, and supports S3 vintage snapshots.',
  },
  {
    id: 'multiple_testing_phacking',
    code: 'GUARD-08',
    title: 'Multiple Testing p-Hacking',
    statisticalFailure:
      'Testing 12 lags across multiple macro indicators at unadjusted α = 0.05 yields ~45% probability of reporting at least one spurious lead-lag discovery per report.',
    macroleakGuard:
      'Applies Benjamini-Hochberg False Discovery Rate (BH-FDR) correction across tested hypotheses, BIC lag penalties, and N_min sample gates (status = skipped when underpowered).',
  },
]
