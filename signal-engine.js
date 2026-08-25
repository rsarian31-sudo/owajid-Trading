/**
 * OWAJID TRADING BOT
 * SMC SIGNAL ENGINE
 * Cloudflare Workers Module
 *
 * Markets:
 * - Binance Crypto
 * - Yahoo Gold
 * - Yahoo Oil
 * - Yahoo Forex
 *
 * Core:
 * Liquidity Sweep
 * MSS / CHOCH
 * BOS
 * Displacement
 * FVG
 * Order Block
 * Supply / Demand
 * HTF Trend
 * Confirmation
 *
 * IMPORTANT:
 * Only CLOSED candles are analysed.
 */

const CONFIG = {
    CANDLE_LIMIT: 250,
    MIN_CANDLES: 80,

    BINANCE_API:
        "https://api.binance.com/api/v3/klines",

    YAHOO_API:
        "https://query1.finance.yahoo.com/v8/finance/chart/",

    ATR_PERIOD: 14,

    SWING_STRENGTH: 2,

    LIQUIDITY_LOOKBACK: 15,

    MIN_SIGNAL_SCORE: 6,

    RR: 3
};


/* =========================================================
   TIMEFRAMES
========================================================= */

const SUPPORTED_TIMEFRAMES = [
    "1M",
    "3M",
    "5M",
    "15M",
    "30M",
    "1H",
    "2H",
    "4H",
    "6H",
    "8H",
    "12H",
    "1D"
];


const BINANCE_INTERVALS = {
    "1M": "1m",
    "3M": "3m",
    "5M": "5m",
    "15M": "15m",
    "30M": "30m",
    "1H": "1h",
    "2H": "2h",
    "4H": "4h",
    "6H": "6h",
    "8H": "8h",
    "12H": "12h",
    "1D": "1d"
};


/* =========================================================
   NORMALIZATION
========================================================= */

export function normalizeTimeframe(value) {

    const tf =
        String(value || "15M")
            .trim()
            .toUpperCase();

    return SUPPORTED_TIMEFRAMES.includes(tf)
        ? tf
        : "15M";
}


export function normalizeSymbol(value) {

    if (!value) {
        return "BINANCE:BTCUSDT";
    }

    return String(value)
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
}


function displaySymbol(symbol) {

    if (symbol.includes(":")) {
        return symbol.split(":").pop();
    }

    return symbol;
}


/* =========================================================
   MARKET DETECTION
========================================================= */

function detectMarket(symbol) {

    const s =
        normalizeSymbol(symbol);

    if (s.startsWith("BINANCE:")) {
        return "CRYPTO";
    }

    if (
        s === "XAUUSD" ||
        s === "OANDA:XAUUSD" ||
        s === "OANDA:XAU_USD" ||
        s === "TVC:GOLD" ||
        s.includes("XAUUSD")
    ) {
        return "GOLD";
    }

    if (
        s === "USOIL" ||
        s === "TVC:USOIL" ||
        s === "TVC:WTI" ||
        s === "OANDA:WTICOUSD" ||
        s.includes("USOIL") ||
        s.includes("WTI")
    ) {
        return "OIL";
    }

    const forexPairs = [
        "EURUSD",
        "GBPUSD",
        "USDJPY",
        "USDCHF",
        "AUDUSD",
        "USDCAD",
        "NZDUSD",
        "EURGBP",
        "EURJPY",
        "GBPJPY"
    ];

    const clean =
        s.replace("OANDA:", "");

    if (forexPairs.includes(clean)) {
        return "FOREX";
    }

    if (s.startsWith("OANDA:")) {
        return "FOREX";
    }

    return "UNKNOWN";
}


/* =========================================================
   YAHOO SYMBOL
========================================================= */

function getYahooSymbol(symbol) {

    const s =
        normalizeSymbol(symbol)
            .replace("OANDA:", "")
            .replace("TVC:", "");


    if (
        s === "XAUUSD" ||
        s === "GOLD"
    ) {
        return "XAUUSD=X";
    }


    if (
        s === "USOIL" ||
        s === "WTI"
    ) {
        return "CL=F";
    }


    if (s === "BRENT") {
        return "BZ=F";
    }


    const forexPairs = [
        "EURUSD",
        "GBPUSD",
        "USDJPY",
        "USDCHF",
        "AUDUSD",
        "USDCAD",
        "NZDUSD",
        "EURGBP",
        "EURJPY",
        "GBPJPY"
    ];


    if (forexPairs.includes(s)) {
        return `${s}=X`;
    }


    return s;
}


/* =========================================================
   TIMEFRAME MINUTES
========================================================= */

function timeframeMinutes(tf) {

    const map = {
        "1M": 1,
        "3M": 3,
        "5M": 5,
        "15M": 15,
        "30M": 30,
        "1H": 60,
        "2H": 120,
        "4H": 240,
        "6H": 360,
        "8H": 480,
        "12H": 720,
        "1D": 1440
    };

    return map[tf] || 15;
}


/* =========================================================
   BINANCE DATA
========================================================= */

async function fetchBinance(
    symbol,
    timeframe
) {

    const clean =
        normalizeSymbol(symbol)
            .replace("BINANCE:", "");

    const interval =
        BINANCE_INTERVALS[timeframe] ||
        "15m";

    const url =
        `${CONFIG.BINANCE_API}` +
        `?symbol=${encodeURIComponent(clean)}` +
        `&interval=${interval}` +
        `&limit=${CONFIG.CANDLE_LIMIT + 5}`;


    const response =
        await fetch(url, {
            headers: {
                "Accept":
                    "application/json"
            }
        });


    if (!response.ok) {
        throw new Error(
            `Binance API error: ${response.status}`
        );
    }


    const data =
        await response.json();


    if (!Array.isArray(data)) {
        throw new Error(
            "Invalid Binance candle data"
        );
    }


    const candles =
        data.map(c => ({
            time: Number(c[0]),
            open: Number(c[1]),
            high: Number(c[2]),
            low: Number(c[3]),
            close: Number(c[4]),
            volume: Number(c[5])
        }));


    return removeIncompleteCandle(
        candles,
        timeframeMinutes(timeframe)
    );
}


/* =========================================================
   YAHOO RAW FETCH
========================================================= */

async function fetchYahooRaw(
    symbol,
    interval,
    range
) {

    const yahoo =
        getYahooSymbol(symbol);


    const url =
        `${CONFIG.YAHOO_API}` +
        `${encodeURIComponent(yahoo)}` +
        `?interval=${interval}` +
        `&range=${range}` +
        `&events=history`;


    const response =
        await fetch(url, {
            headers: {
                "Accept":
                    "application/json",

                "User-Agent":
                    "Mozilla/5.0"
            }
        });


    if (!response.ok) {
        throw new Error(
            `Yahoo API error: ${response.status}`
        );
    }


    const data =
        await response.json();


    const result =
        data?.chart?.result?.[0];


    if (!result) {
        throw new Error(
            "Yahoo returned no market data"
        );
    }


    const timestamps =
        result.timestamp || [];


    const quote =
        result.indicators
            ?.quote?.[0];


    if (!quote) {
        throw new Error(
            "Yahoo candle data unavailable"
        );
    }


    const candles = [];


    for (
        let i = 0;
        i < timestamps.length;
        i++
    ) {

        const open =
            quote.open?.[i];

        const high =
            quote.high?.[i];

        const low =
            quote.low?.[i];

        const close =
            quote.close?.[i];

        const volume =
            quote.volume?.[i] ?? 0;


        if (
            open == null ||
            high == null ||
            low == null ||
            close == null
        ) {
            continue;
        }


        candles.push({
            time:
                Number(timestamps[i]) * 1000,

            open: Number(open),
            high: Number(high),
            low: Number(low),
            close: Number(close),

            volume: Number(volume)
        });
    }


    return candles;
}


/* =========================================================
   YAHOO RANGE
========================================================= */

function yahooBaseData(
    timeframe
) {

    switch (timeframe) {

        case "1M":
        case "3M":
        case "5M":
            return {
                interval: "1m",
                range: "5d"
            };

        case "15M":
        case "30M":
            return {
                interval: "5m",
                range: "1mo"
            };

        case "1H":
        case "2H":
        case "4H":
        case "6H":
        case "8H":
        case "12H":
            return {
                interval: "60m",
                range: "6mo"
            };

        case "1D":
            return {
                interval: "1d",
                range: "2y"
            };

        default:
            return {
                interval: "5m",
                range: "1mo"
            };
    }
}


/* =========================================================
   AGGREGATE CANDLES
========================================================= */

function aggregateCandles(
    candles,
    minutes
) {

    if (
        !candles.length ||
        minutes <= 1
    ) {
        return candles;
    }


    const intervalMs =
        minutes * 60 * 1000;


    const groups = new Map();


    for (const candle of candles) {

        const bucket =
            Math.floor(
                candle.time / intervalMs
            ) * intervalMs;


        if (!groups.has(bucket)) {

            groups.set(
                bucket,
                {
                    time: bucket,

                    open:
                        candle.open,

                    high:
                        candle.high,

                    low:
                        candle.low,

                    close:
                        candle.close,

                    volume:
                        candle.volume
                }
            );

        } else {

            const group =
                groups.get(bucket);


            group.high =
                Math.max(
                    group.high,
                    candle.high
                );


            group.low =
                Math.min(
                    group.low,
                    candle.low
                );


            group.close =
                candle.close;


            group.volume +=
                candle.volume;
        }
    }


    return Array
        .from(groups.values())
        .sort(
            (a, b) =>
                a.time - b.time
        );
}


/* =========================================================
   CLOSED CANDLE FILTER
========================================================= */

function removeIncompleteCandle(
    candles,
    minutes
) {

    if (!candles.length) {
        return candles;
    }


    const now =
        Date.now();


    const intervalMs =
        minutes * 60 * 1000;


    return candles.filter(
        candle =>
            candle.time +
                intervalMs <=
            now
    );
}


/* =========================================================
   YAHOO CANDLES
========================================================= */

async function fetchYahoo(
    symbol,
    timeframe
) {

    const base =
        yahooBaseData(timeframe);


    let candles =
        await fetchYahooRaw(
            symbol,
            base.interval,
            base.range
        );


    candles =
        removeIncompleteCandle(
            candles,
            base.interval === "1m"
                ? 1
                : base.interval === "5m"
                    ? 5
                    : base.interval === "60m"
                        ? 60
                        : 1440
        );


    const targetMinutes =
        timeframeMinutes(timeframe);


    const sourceMinutes =
        base.interval === "1m"
            ? 1
            : base.interval === "5m"
                ? 5
                : base.interval === "60m"
                    ? 60
                    : 1440;


    if (
        targetMinutes >
        sourceMinutes
    ) {

        candles =
            aggregateCandles(
                candles,
                targetMinutes
            );
    }


    return candles.slice(
        -CONFIG.CANDLE_LIMIT
    );
}


/* =========================================================
   MARKET DATA
========================================================= */

async function fetchMarketData(
    symbol,
    timeframe
) {

    const market =
        detectMarket(symbol);


    if (market === "CRYPTO") {

        return fetchBinance(
            symbol,
            timeframe
        );
    }


    if (
        market === "GOLD" ||
        market === "OIL" ||
        market === "FOREX"
    ) {

        return fetchYahoo(
            symbol,
            timeframe
        );
    }


    throw new Error(
        `Unsupported market: ${symbol}`
    );
}


/* =========================================================
   BASIC HELPERS
========================================================= */

function last(candles) {

    return candles[
        candles.length - 1
    ];
}


function getPrevious(candles) {

    return candles[
        candles.length - 2
    ];
}


function body(candle) {

    return Math.abs(
        candle.close -
        candle.open
    );
}


function bullish(candle) {

    return candle.close >
        candle.open;
}


function bearish(candle) {

    return candle.close <
        candle.open;
}


function candleRange(candle) {

    return candle.high -
        candle.low;
}


/* =========================================================
   ATR
========================================================= */

function calculateATR(
    candles,
    period = CONFIG.ATR_PERIOD
) {

    if (
        candles.length <
        period + 1
    ) {
        return 0;
    }


    const trs = [];


    for (
        let i = 1;
        i < candles.length;
        i++
    ) {

        const current =
            candles[i];

        const previous =
            candles[i - 1];


        const tr =
            Math.max(

                current.high -
                    current.low,

                Math.abs(
                    current.high -
                    previous.close
                ),

                Math.abs(
                    current.low -
                    previous.close
                )
            );


        trs.push(tr);
    }


    const recent =
        trs.slice(-period);


    return recent.reduce(
        (sum, value) =>
            sum + value,
        0
    ) / recent.length;
}


/* =========================================================
   SWINGS
========================================================= */

function isSwingHigh(
    candles,
    index,
    strength = 2
) {

    if (
        index < strength ||
        index >=
            candles.length -
            strength
    ) {
        return false;
    }


    const price =
        candles[index].high;


    for (
        let i = 1;
        i <= strength;
        i++
    ) {

        if (
            candles[index - i].high >=
            price
        ) {
            return false;
        }


        if (
            candles[index + i].high >=
            price
        ) {
            return false;
        }
    }


    return true;
}


function isSwingLow(
    candles,
    index,
    strength = 2
) {

    if (
        index < strength ||
        index >=
            candles.length -
            strength
    ) {
        return false;
    }


    const price =
        candles[index].low;


    for (
        let i = 1;
        i <= strength;
        i++
    ) {

        if (
            candles[index - i].low <=
            price
        ) {
            return false;
        }


        if (
            candles[index + i].low <=
            price
        ) {
            return false;
        }
    }


    return true;
}


function findSwings(candles) {

    const highs = [];
    const lows = [];


    for (
        let i = CONFIG.SWING_STRENGTH;
        i <
            candles.length -
            CONFIG.SWING_STRENGTH;
        i++
    ) {

        if (
            isSwingHigh(
                candles,
                i,
                CONFIG.SWING_STRENGTH
            )
        ) {

            highs.push({
                index: i,
                price:
                    candles[i].high
            });
        }


        if (
            isSwingLow(
                candles,
                i,
                CONFIG.SWING_STRENGTH
            )
        ) {

            lows.push({
                index: i,
                price:
                    candles[i].low
            });
        }
    }


    return {
        highs,
        lows
    };
}


/* =========================================================
   MARKET STRUCTURE
========================================================= */

function analyzeStructure(
    candles
) {

    const swings =
        findSwings(candles);


    let trend =
        "SIDEWAYS";

    let structure =
        "NONE";


    if (
        swings.highs.length >= 2 &&
        swings.lows.length >= 2
    ) {

        const h1 =
            swings.highs[
                swings.highs.length - 2
            ].price;


        const h2 =
            swings.highs[
                swings.highs.length - 1
            ].price;


        const l1 =
            swings.lows[
                swings.lows.length - 2
            ].price;


        const l2 =
            swings.lows[
                swings.lows.length - 1
            ].price;


        if (
            h2 > h1 &&
            l2 > l1
        ) {

            trend = "BULLISH";
            structure = "HH / HL";

        } else if (
            h2 < h1 &&
            l2 < l1
        ) {

            trend = "BEARISH";
            structure = "LH / LL";
        }
    }


    return {
        trend,
        structure,
        swings
    };
}


/* =========================================================
   LIQUIDITY SWEEP
========================================================= */

function detectLiquiditySweep(
    candles
) {

    const current =
        last(candles);


    const lookback =
        candles.slice(
            -CONFIG.LIQUIDITY_LOOKBACK - 1,
            -1
        );


    if (!lookback.length) {

        return {
            detected: false,
            direction: null,
            level: null
        };
    }


    const previousHigh =
        Math.max(
            ...lookback.map(
                c => c.high
            )
        );


    const previousLow =
        Math.min(
            ...lookback.map(
                c => c.low
            )
        );


    if (
        current.high >
            previousHigh &&
        current.close <
            previousHigh
    ) {

        return {
            detected: true,
            direction: "BEARISH",
            level: previousHigh
        };
    }


    if (
        current.low <
            previousLow &&
        current.close >
            previousLow
    ) {

        return {
            detected: true,
            direction: "BULLISH",
            level: previousLow
        };
    }


    return {
        detected: false,
        direction: null,
        level: null
    };
}


/* =========================================================
   MSS / CHOCH
========================================================= */

function detectMSS(
    candles,
    structure
) {

    const current =
        last(candles);


    const highs =
        structure.swings.highs;


    const lows =
        structure.swings.lows;


    if (
        highs.length < 2 ||
        lows.length < 2
    ) {

        return {
            detected: false,
            direction: null,
            type: null
        };
    }


    const lastHigh =
        highs[highs.length - 1]
            .price;


    const lastLow =
        lows[lows.length - 1]
            .price;


    if (
        current.close >
        lastHigh
    ) {

        return {
            detected: true,
            direction: "BULLISH",
            type:
                structure.trend ===
                "BEARISH"
                    ? "CHOCH"
                    : "MSS"
        };
    }


    if (
        current.close <
        lastLow
    ) {

        return {
            detected: true,
            direction: "BEARISH",
            type:
                structure.trend ===
                "BULLISH"
                    ? "CHOCH"
                    : "MSS"
        };
    }


    return {
        detected: false,
        direction: null,
        type: null
    };
}


/* =========================================================
   BOS
========================================================= */

function detectBOS(
    candles,
    structure
) {

    const current =
        last(candles);


    const highs =
        structure.swings.highs;


    const lows =
        structure.swings.lows;


    if (
        highs.length < 1 ||
        lows.length < 1
    ) {

        return {
            detected: false,
            direction: null
        };
    }


    const recentHigh =
        highs[highs.length - 1]
            .price;


    const recentLow =
        lows[lows.length - 1]
            .price;


    if (
        current.close >
        recentHigh
    ) {

        return {
            detected: true,
            direction: "BULLISH"
        };
    }


    if (
        current.close <
        recentLow
    ) {

        return {
            detected: true,
            direction: "BEARISH"
        };
    }


    return {
        detected: false,
        direction: null
    };
}


/* =========================================================
   DISPLACEMENT
========================================================= */

function detectDisplacement(
    candles
) {

    const current =
        last(candles);


    const atr =
        calculateATR(
            candles
        );


    if (!atr) {

        return {
            detected: false,
            direction: null
        };
    }


    const strong =
        body(current) >=
        atr * 1.25;


    if (!strong) {

        return {
            detected: false,
            direction: null
        };
    }


    if (
        bullish(current)
    ) {

        return {
            detected: true,
            direction: "BULLISH"
        };
    }


    if (
        bearish(current)
    ) {

        return {
            detected: true,
            direction: "BEARISH"
        };
    }


    return {
        detected: false,
        direction: null
    };
}


/* =========================================================
   FVG
========================================================= */

function detectFVG(
    candles
) {

    if (
        candles.length < 3
    ) {

        return {
            detected: false,
            direction: null,
            zone: null
        };
    }


    const a =
        candles[
            candles.length - 3
        ];


    const b =
        candles[
            candles.length - 2
        ];


    const c =
        candles[
            candles.length - 1
        ];


    if (
        c.low > a.high &&
        bullish(b)
    ) {

        return {
            detected: true,
            direction: "BULLISH",

            zone: {
                low: a.high,
                high: c.low
            }
        };
    }


    if (
        c.high < a.low &&
        bearish(b)
    ) {

        return {
            detected: true,
            direction: "BEARISH",

            zone: {
                low: c.high,
                high: a.low
            }
        };
    }


    return {
        detected: false,
        direction: null,
        zone: null
    };
}


/* =========================================================
   ORDER BLOCK
========================================================= */

function detectOrderBlock(
    candles
) {

    if (
        candles.length < 10
    ) {

        return {
            detected: false,
            direction: null,
            zone: null
        };
    }


    const atr =
        calculateATR(
            candles
        );


    if (!atr) {

        return {
            detected: false,
            direction: null,
            zone: null
        };
    }


    for (
        let i =
            candles.length - 2;
        i >=
            Math.max(
                0,
                candles.length - 8
            );
        i--
    ) {

        const candle =
            candles[i];


        const next =
            candles[i + 1];


        if (!next) continue;


        /*
         * Bullish Order Block
         */

        if (
            bearish(candle) &&
            bullish(next) &&
            body(next) >=
                atr * 0.8 &&
            next.close >
                candle.high
        ) {

            return {
                detected: true,
                direction: "BULLISH",

                zone: {
                    low: candle.low,
                    high: candle.high
                }
            };
        }


        /*
         * Bearish Order Block
         */

        if (
            bullish(candle) &&
            bearish(next) &&
            body(next) >=
                atr * 0.8 &&
            next.close <
                candle.low
        ) {

            return {
                detected: true,
                direction: "BEARISH",

                zone: {
                    low: candle.low,
                    high: candle.high
                }
            };
        }
    }


    return {
        detected: false,
        direction: null,
        zone: null
    };
}


/* =========================================================
   SUPPLY / DEMAND
========================================================= */

function findZones(
    candles
) {

    const demand = [];
    const supply = [];


    const swings =
        findSwings(candles);


    for (
        const swing of
        swings.lows.slice(-5)
    ) {

        const candle =
            candles[swing.index];


        demand.push({
            low: candle.low,
            high: candle.high,
            score: 1,
            status: "WAITING"
        });
    }


    for (
        const swing of
        swings.highs.slice(-5)
    ) {

        const candle =
            candles[swing.index];


        supply.push({
            low: candle.low,
            high: candle.high,
            score: 1,
            status: "WAITING"
        });
    }


    return {
        demand:
            demand.slice(-3),

        supply:
            supply.slice(-3)
    };
}


/* =========================================================
   ZONE PROXIMITY
========================================================= */

function priceInsideZone(
    price,
    zone
) {

    return (
        price >= zone.low &&
        price <= zone.high
    );
}


function zoneDistance(
    price,
    zone
) {

    if (
        priceInsideZone(
            price,
            zone
        )
    ) {
        return 0;
    }


    if (price < zone.low) {
        return zone.low - price;
    }


    return price - zone.high;
}


function nearestZone(
    price,
    zones
) {

    let nearest = null;
    let distance = Infinity;


    for (
        const zone of zones
    ) {

        const d =
            zoneDistance(
                price,
                zone
            );


        if (d < distance) {

            distance = d;

            nearest = {
                ...zone,
                distance: d
            };
        }
    }


    return nearest;
}


/* =========================================================
   HTF TIMEFRAME
========================================================= */

function getHTFTimeframe(
    timeframe
) {

    const map = {

        "1M": "1H",
        "3M": "1H",
        "5M": "1H",

        "15M": "4H",
        "30M": "4H",

        "1H": "4H",
        "2H": "4H",

        "4H": "1D",
        "6H": "1D",
        "8H": "1D",
        "12H": "1D",

        "1D": "1D"
    };


    return map[timeframe] || "4H";
}


/* =========================================================
   HTF TREND
========================================================= */

async function calculateHTFTrend(
    symbol,
    timeframe,
    fallback
) {

    const htf =
        getHTFTimeframe(
            timeframe
        );


    if (
        htf === timeframe
    ) {
        return fallback;
    }


    try {

        const candles =
            await fetchMarketData(
                symbol,
                htf
            );


        if (
            candles.length <
            CONFIG.MIN_CANDLES
        ) {
            return fallback;
        }


        return analyzeStructure(
            candles
        ).trend;

    } catch (error) {

        return fallback;
    }
}


/* =========================================================
   CONFIRMATION
========================================================= */

function detectConfirmation(
    candles,
    direction
) {

    const current =
        last(candles);


    const previousCandle =
        getPrevious(candles);


    if (
        !current ||
        !previousCandle
    ) {
        return false;
    }


    /*
     * Break previous candle
     */

    if (
        direction === "BULLISH" &&
        current.close >
            previousCandle.high
    ) {
        return true;
    }


    if (
        direction === "BEARISH" &&
        current.close <
            previousCandle.low
    ) {
        return true;
    }


    /*
     * Bullish engulfing
     */

    if (
        direction === "BULLISH" &&
        bullish(current) &&
        bearish(previousCandle) &&
        current.close >
            previousCandle.open &&
        current.open <=
            previousCandle.close
    ) {
        return true;
    }


    /*
     * Bearish engulfing
     */

    if (
        direction === "BEARISH" &&
        bearish(current) &&
        bullish(previousCandle) &&
        current.close <
            previousCandle.open &&
        current.open >=
            previousCandle.close
    ) {
        return true;
    }


    return false;
}


/* =========================================================
   ZONE RETEST
========================================================= */

function detectRetest(
    candles,
    zone,
    direction
) {

    if (!zone) {
        return false;
    }


    const recent =
        candles.slice(-6);


    for (
        const candle of recent
    ) {

        const touched =
            candle.high >=
                zone.low &&
            candle.low <=
                zone.high;


        if (!touched) continue;


        if (
            direction === "BULLISH" &&
            candle.close >
                candle.open
        ) {
            return true;
        }


        if (
            direction === "BEARISH" &&
            candle.close <
                candle.open
        ) {
            return true;
        }
    }


    return false;
}


/* =========================================================
   SMC SCORE
========================================================= */

function calculateScore(
    results,
    direction
) {

    const checklist = {};

    let score = 0;


    /*
     * Liquidity Sweep = 2
     */

    checklist.liquiditySweep =
        results.liquidity.detected &&
        results.liquidity.direction ===
            direction;


    if (
        checklist.liquiditySweep
    ) {
        score += 2;
    }


    /*
     * MSS / CHOCH = 2
     */

    checklist.mssChoch =
        results.mss.detected &&
        results.mss.direction ===
            direction;


    if (
        checklist.mssChoch
    ) {
        score += 2;
    }


    /*
     * BOS = 1
     */

    checklist.bos =
        results.bos.detected &&
        results.bos.direction ===
            direction;


    if (checklist.bos) {
        score += 1;
    }


    /*
     * Displacement = 1
     */

    checklist.displacement =
        results.displacement.detected &&
        results.displacement.direction ===
            direction;


    if (
        checklist.displacement
    ) {
        score += 1;
    }


    /*
     * FVG = 1
     */

    checklist.fvg =
        results.fvg.detected &&
        results.fvg.direction ===
            direction;


    if (checklist.fvg) {
        score += 1;
    }


    /*
     * Order Block = 1
     */

    checklist.orderBlock =
        results.orderBlock.detected &&
        results.orderBlock.direction ===
            direction;


    if (
        checklist.orderBlock
    ) {
        score += 1;
    }


    /*
     * HTF = 1
     */

    checklist.htfTrend =
        results.htfTrend ===
        direction;


    if (
        checklist.htfTrend
    ) {
        score += 1;
    }


    /*
     * Confirmation = 1
     */

    checklist.confirmation =
        results.confirmation;


    if (
        checklist.confirmation
    ) {
        score += 1;
    }


    /*
     * Zone Retest = 1
     */

    checklist.retest =
        results.retest;


    if (
        checklist.retest
    ) {
        score += 1;
    }


    return {
        score,
        maxScore: 11,
        checklist
    };
}


/* =========================================================
   SEQUENCE FILTER
========================================================= */

function passesSMCSequence(
    results,
    direction
) {

    const liquidity =
        results.liquidity.detected &&
        results.liquidity.direction ===
            direction;


    const mss =
        results.mss.detected &&
        results.mss.direction ===
            direction;


    const displacement =
        results.displacement.detected &&
        results.displacement.direction ===
            direction;


    /*
     * Strong SMC sequence
     */

    if (
        liquidity &&
        mss &&
        displacement
    ) {
        return true;
    }


    /*
     * Continuation sequence
     */

    const bos =
        results.bos.detected &&
        results.bos.direction ===
            direction;


    const htf =
        results.htfTrend ===
        direction;


    if (
        bos &&
        displacement &&
        htf
    ) {
        return true;
    }


    return false;
}


/* =========================================================
   FINAL SIGNAL
========================================================= */

function determineSignal(
    bullish,
    bearish,
    bullishSequence,
    bearishSequence
) {

    if (
        bullishSequence &&
        bullish.score >=
            CONFIG.MIN_SIGNAL_SCORE &&
        bullish.score >
            bearish.score
    ) {
        return "BUY";
    }


    if (
        bearishSequence &&
        bearish.score >=
            CONFIG.MIN_SIGNAL_SCORE &&
        bearish.score >
            bullish.score
    ) {
        return "SELL";
    }


    return "WAITING";
}


/* =========================================================
   PRICE ROUNDING
========================================================= */

function roundPrice(price) {

    if (
        price == null ||
        !Number.isFinite(price)
    ) {
        return null;
    }


    if (price >= 1000) {
        return Number(
            price.toFixed(2)
        );
    }


    if (price >= 1) {
        return Number(
            price.toFixed(4)
        );
    }


    return Number(
        price.toFixed(6)
    );
}


/* =========================================================
   TRADE LEVELS
========================================================= */

function calculateTradeLevels(
    candles,
    signal,
    orderBlock
) {

    const current =
        last(candles);


    const price =
        current.close;


    const atr =
        calculateATR(
            candles
        );


    if (
        signal === "WAITING" ||
        !atr
    ) {

        return {
            entry:
                roundPrice(price),

            stopLoss: null,

            takeProfit: null,

            rr: "1:3"
        };
    }


    let entry =
        price;


    let stopLoss;


    /*
     * Prefer OB boundary for SL
     */

    if (
        orderBlock.detected &&
        orderBlock.zone
    ) {

        if (
            signal === "BUY"
        ) {

            stopLoss =
                Math.min(
                    orderBlock.zone.low -
                        atr * 0.15,

                    entry -
                        atr
                );

        } else {

            stopLoss =
                Math.max(
                    orderBlock.zone.high +
                        atr * 0.15,

                    entry +
                        atr
                );
        }

    } else {

        stopLoss =
            signal === "BUY"
                ? entry - atr
                : entry + atr;
    }


    const risk =
        Math.abs(
            entry -
            stopLoss
        );


    const takeProfit =
        signal === "BUY"
            ? entry +
                risk * CONFIG.RR
            : entry -
                risk * CONFIG.RR;


    return {

        entry:
            roundPrice(entry),

        stopLoss:
            roundPrice(stopLoss),

        takeProfit:
            roundPrice(takeProfit),

        rr: "1:3"
    };
}


/* =========================================================
   ZONE FORMAT
========================================================= */

function formatZones(
    zones
) {

    return {

        demand:
            zones.demand.map(
                (zone, index) => ({
                    name:
                        `D${index + 1}`,

                    low:
                        roundPrice(
                            zone.low
                        ),

                    high:
                        roundPrice(
                            zone.high
                        ),

                    score:
                        zone.score,

                    status:
                        zone.status
                })
            ),


        supply:
            zones.supply.map(
                (zone, index) => ({
                    name:
                        `S${index + 1}`,

                    low:
                        roundPrice(
                            zone.low
                        ),

                    high:
                        roundPrice(
                            zone.high
                        ),

                    score:
                        zone.score,

                    status:
                        zone.status
                })
            )
    };
}


/* =========================================================
   ANALYZE MARKET
========================================================= */

export async function analyzeMarket(
    symbolInput,
    timeframeInput
) {

    const symbol =
        normalizeSymbol(
            symbolInput
        );


    const timeframe =
        normalizeTimeframe(
            timeframeInput
        );


    const market =
        detectMarket(symbol);


    if (
        market === "UNKNOWN"
    ) {

        throw new Error(
            `Unsupported market symbol: ${symbol}`
        );
    }


    /*
     * Fetch CLOSED candles
     */

    const candles =
        await fetchMarketData(
            symbol,
            timeframe
        );


    if (
        candles.length <
        CONFIG.MIN_CANDLES
    ) {

        throw new Error(
            `Not enough closed candles. Received ${candles.length}`
        );
    }


    const current =
        last(candles);


    /*
     * Main structure
     */

    const structure =
        analyzeStructure(
            candles
        );


    /*
     * Models
     */

    const liquidity =
        detectLiquiditySweep(
            candles
        );


    const mss =
        detectMSS(
            candles,
            structure
        );


    const bos =
        detectBOS(
            candles,
            structure
        );


    const displacement =
        detectDisplacement(
            candles
        );


    const fvg =
        detectFVG(
            candles
        );


    const orderBlock =
        detectOrderBlock(
            candles
        );


    /*
     * HTF
     */

    const htfTrend =
        await calculateHTFTrend(
            symbol,
            timeframe,
            structure.trend
        );


    /*
     * Zones
     */

    const zones =
        findZones(
            candles
        );


    /*
     * Nearest zones
     */

    const nearestDemand =
        nearestZone(
            current.close,
            zones.demand
        );


    const nearestSupply =
        nearestZone(
            current.close,
            zones.supply
        );


    /*
     * Retest
     */

    const bullishRetest =
        detectRetest(
            candles,
            orderBlock.direction ===
                "BULLISH"
                ? orderBlock.zone
                : nearestDemand,
            "BULLISH"
        );


    const bearishRetest =
        detectRetest(
            candles,
            orderBlock.direction ===
                "BEARISH"
                ? orderBlock.zone
                : nearestSupply,
            "BEARISH"
        );


    /*
     * Confirmation
     */

    const bullishConfirmation =
        detectConfirmation(
            candles,
            "BULLISH"
        );


    const bearishConfirmation =
        detectConfirmation(
            candles,
            "BEARISH"
        );


    /*
     * Bullish result
     */

    const bullishResults = {

        liquidity,

        mss,

        bos,

        displacement,

        fvg,

        orderBlock,

        htfTrend,

        confirmation:
            bullishConfirmation,

        retest:
            bullishRetest
    };


    /*
     * Bearish result
     */

    const bearishResults = {

        liquidity,

        mss,

        bos,

        displacement,

        fvg,

        orderBlock,

        htfTrend,

        confirmation:
            bearishConfirmation,

        retest:
            bearishRetest
    };


    /*
     * Scores
     */

    const bullishScore =
        calculateScore(
            bullishResults,
            "BULLISH"
        );


    const bearishScore =
        calculateScore(
            bearishResults,
            "BEARISH"
        );


    /*
     * Sequence
     */

    const bullishSequence =
        passesSMCSequence(
            bullishResults,
            "BULLISH"
        );


    const bearishSequence =
        passesSMCSequence(
            bearishResults,
            "BEARISH"
        );


    /*
     * Final signal
     */

    const signal =
        determineSignal(
            bullishScore,
            bearishScore,
            bullishSequence,
            bearishSequence
        );


    /*
     * Final score
     */

    const finalScore =
        signal === "BUY"
            ? bullishScore.score
            : signal === "SELL"
                ? bearishScore.score
                : Math.max(
                    bullishScore.score,
                    bearishScore.score
                );


    /*
     * Trade
     */

    const trade =
        calculateTradeLevels(
            candles,
            signal,
            orderBlock
        );


    /*
     * Zone status
     */

    let zoneStatus =
        "WAITING";


    const atr =
        calculateATR(
            candles
        );


    if (atr) {

        const distances = [];


        if (nearestDemand) {
            distances.push(
                nearestDemand.distance
            );
        }


        if (nearestSupply) {
            distances.push(
                nearestSupply.distance
            );
        }


        if (distances.length) {

            const nearestDistance =
                Math.min(
                    ...distances
                );


            if (
                nearestDistance <=
                atr * 0.5
            ) {

                zoneStatus =
                    "NEAR ZONE";

            } else if (
                nearestDistance <=
                atr * 1.5
            ) {

                zoneStatus =
                    "APPROACHING";
            }
        }
    }


    /*
     * Magnet
     */

    let magnet =
        "NONE";


    if (
        nearestDemand &&
        nearestSupply
    ) {

        magnet =
            nearestDemand.distance <
            nearestSupply.distance
                ? "DEMAND MAGNET"
                : "SUPPLY MAGNET";

    } else if (
        nearestDemand
    ) {

        magnet =
            "DEMAND MAGNET";

    } else if (
        nearestSupply
    ) {

        magnet =
            "SUPPLY MAGNET";
    }


    /*
     * Return
     */

    return {

        success: true,


        engine: {
            name:
                "OWAJID-SMC-ENGINE",

            version:
                "2.0.0",

            status:
                "READY"
        },


        market: {

            symbol,

            displaySymbol:
                displaySymbol(symbol),

            type:
                market,

            timeframe,

            htfTimeframe:
                getHTFTimeframe(
                    timeframe
                )
        },


        price: {

            current:
                roundPrice(
                    current.close
                ),

            entry:
                trade.entry,

            stopLoss:
                trade.stopLoss,

            takeProfit:
                trade.takeProfit
        },


        signal: {

            value:
                signal,

            score:
                `${finalScore}/11`,

            bullishScore:
                `${bullishScore.score}/11`,

            bearishScore:
                `${bearishScore.score}/11`,

            minimumScore:
                CONFIG.MIN_SIGNAL_SCORE,

            rr:
                trade.rr
        },


        structure: {

            trend:
                structure.trend,

            structure:
                structure.structure,

            htfTrend
        },


        strategy: {

            liquiditySweep:
                signal === "BUY"
                    ? bullishScore.checklist
                        .liquiditySweep
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .liquiditySweep
                        : false,

            mssChoch:
                signal === "BUY"
                    ? bullishScore.checklist
                        .mssChoch
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .mssChoch
                        : false,

            bos:
                signal === "BUY"
                    ? bullishScore.checklist.bos
                    : signal === "SELL"
                        ? bearishScore.checklist.bos
                        : false,

            displacement:
                signal === "BUY"
                    ? bullishScore.checklist
                        .displacement
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .displacement
                        : false,

            fvg:
                signal === "BUY"
                    ? bullishScore.checklist.fvg
                    : signal === "SELL"
                        ? bearishScore.checklist.fvg
                        : false,

            orderBlock:
                signal === "BUY"
                    ? bullishScore.checklist
                        .orderBlock
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .orderBlock
                        : false,

            htfAlignment:
                signal === "BUY"
                    ? bullishScore.checklist
                        .htfTrend
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .htfTrend
                        : false,

            confirmation:
                signal === "BUY"
                    ? bullishScore.checklist
                        .confirmation
                    : signal === "SELL"
                        ? bearishScore.checklist
                            .confirmation
                        : false,

            retest:
                signal === "BUY"
                    ? bullishScore.checklist.retest
                    : signal === "SELL"
                        ? bearishScore.checklist.retest
                        : false,

            smcSequence:
                signal === "BUY"
                    ? bullishSequence
                    : signal === "SELL"
                        ? bearishSequence
                        : false
        },


        zones:
            formatZones(
                zones
            ),


        details: {

            nearestDemand:
                nearestDemand
                    ? {
                        low:
                            roundPrice(
                                nearestDemand.low
                            ),

                        high:
                            roundPrice(
                                nearestDemand.high
                            ),

                        distance:
                            roundPrice(
                                nearestDemand.distance
                            )
                    }
                    : null,

            nearestSupply:
                nearestSupply
                    ? {
                        low:
                            roundPrice(
                                nearestSupply.low
                            ),

                        high:
                            roundPrice(
                                nearestSupply.high
                            ),

                        distance:
                            roundPrice(
                                nearestSupply.distance
                            )
                    }
                    : null,

            zoneStatus,

            magnet
        },


        raw: {

            liquiditySweep:
                liquidity,

            mss,

            bos,

            displacement,

            fvg,

            orderBlock,

            atr:
                roundPrice(atr)
        },


        data: {

            candlesAnalyzed:
                candles.length,

            candleStatus:
                "CLOSED_ONLY"
        },


        timestamp:
            new Date().toISOString()
    };
                }
