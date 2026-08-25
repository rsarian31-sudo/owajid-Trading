/* =========================================================
   MY TRADING BOT
   SIGNAL ENGINE v1.0

   Supported:
   - Crypto: Binance public market data
   - Forex / Gold / Oil: Twelve Data API
   - Timeframes: 1m, 5m, 15m, 30m, 1h, 4h, 1d
   - Liquidity Sweep
   - MSS / CHOCH
   - BOS
   - Order Block
   - FVG
   - Displacement
   - HTF Trend
   - Confirmation
   - Supply / Demand
   - Entry / SL / TP
   - RR
   - Score

   IMPORTANT:
   Twelve Data API key is optional.
   Crypto works without an API key.
   ========================================================= */


/* =========================================================
   CONFIGURATION
   ========================================================= */

const SIGNAL_ENGINE_CONFIG = {

    refreshMs: 30000,

    candleLimit: 200,

    scoreForSignal: 6,

    rr: 3,

    htfMap: {
        "1m": "15m",
        "5m": "1h",
        "15m": "4h",
        "30m": "4h",
        "1h": "4h",
        "4h": "1d",
        "1d": "1d"
    },

    /*
       Add your Twelve Data API key here later if required.

       Example:

       twelveDataApiKey: "YOUR_KEY"

       DO NOT put a secret/private exchange key here.
       This engine only uses public market data.
    */

    twelveDataApiKey: "",

    debug: true
};


/* =========================================================
   GLOBAL STATE
   ========================================================= */

const SignalEngineState = {

    symbol: "BINANCE:BTCUSDT",

    timeframe: "15m",

    candles: [],

    htfCandles: [],

    signal: "WAITING",

    score: 0,

    price: null,

    entry: null,

    stopLoss: null,

    takeProfit: null,

    rr: SIGNAL_ENGINE_CONFIG.rr,

    analysis: {},

    zones: [],

    history: [],

    running: false,

    lastUpdate: null,

    error: null
};


/* =========================================================
   LOG
   ========================================================= */

function engineLog(...args) {

    if (SIGNAL_ENGINE_CONFIG.debug) {

        console.log(
            "[MY TRADING BOT]",
            ...args
        );

    }

}


/* =========================================================
   TIMEFRAME NORMALIZATION
   ========================================================= */

function normalizeTimeframe(timeframe) {

    const tf = String(timeframe || "15m")
        .toLowerCase()
        .trim();

    const map = {

        "1": "1m",
        "1m": "1m",

        "3": "3m",
        "3m": "3m",

        "5": "5m",
        "5m": "5m",

        "15": "15m",
        "15m": "15m",

        "30": "30m",
        "30m": "30m",

        "60": "1h",
        "1h": "1h",

        "120": "2h",
        "2h": "2h",

        "240": "4h",
        "4h": "4h",

        "360": "6h",
        "6h": "6h",

        "720": "12h",
        "12h": "12h",

        "d": "1d",
        "1d": "1d"
    };

    return map[tf] || "15m";
}


/* =========================================================
   SYMBOL HELPERS
   ========================================================= */

function cleanSymbol(symbol) {

    return String(symbol || "")
        .trim()
        .toUpperCase();

}


function getExchange(symbol) {

    const parts = cleanSymbol(symbol).split(":");

    return parts.length > 1
        ? parts[0]
        : "";

}


function getTicker(symbol) {

    const value = cleanSymbol(symbol);

    if (value.includes(":")) {

        return value.split(":").pop();

    }

    return value;

}


function isCrypto(symbol) {

    const value = cleanSymbol(symbol);

    return (

        value.startsWith("BINANCE:") ||

        value.startsWith("BYBIT:") ||

        value.startsWith("COINBASE:") ||

        value.startsWith("OKX:")

    );

}


function isForex(symbol) {

    const value = cleanSymbol(symbol);

    return (

        value.startsWith("OANDA:") &&

        !value.includes("XAU") &&

        !value.includes("XAG")

    );

}


function isGold(symbol) {

    const value = cleanSymbol(symbol);

    return (

        value.includes("XAUUSD") ||

        value.includes("XAU/USD")

    );

}


function isOil(symbol) {

    const value = cleanSymbol(symbol);

    return (

        value.includes("USOIL") ||

        value.includes("WTI") ||

        value.includes("XBRUSD") ||

        value.includes("BRENT")

    );

}


/* =========================================================
   BINANCE SYMBOL
   ========================================================= */

function getBinanceSymbol(symbol) {

    const ticker = getTicker(symbol);

    return ticker
        .replace("/", "")
        .replace("-", "");

}


/* =========================================================
   TIMEFRAME → BINANCE INTERVAL
   ========================================================= */

function getBinanceInterval(timeframe) {

    const tf = normalizeTimeframe(timeframe);

    const map = {

        "1m": "1m",
        "3m": "3m",
        "5m": "5m",
        "15m": "15m",
        "30m": "30m",
        "1h": "1h",
        "2h": "2h",
        "4h": "4h",
        "6h": "6h",
        "12h": "12h",
        "1d": "1d"

    };

    return map[tf] || "15m";

}


/* =========================================================
   TWELVE DATA INTERVAL
   ========================================================= */

function getTwelveInterval(timeframe) {

    const tf = normalizeTimeframe(timeframe);

    const map = {

        "1m": "1min",
        "5m": "5min",
        "15m": "15min",
        "30m": "30min",
        "1h": "1h",
        "4h": "4h",
        "1d": "1day"

    };

    return map[tf] || "15min";

}


/* =========================================================
   TWELVE DATA SYMBOL
   ========================================================= */

function getTwelveSymbol(symbol) {

    const value = cleanSymbol(symbol);

    if (isGold(value)) {

        return "XAU/USD";

    }

    if (isOil(value)) {

        return "WTI";

    }

    if (value.startsWith("OANDA:")) {

        const pair =
            value
                .replace("OANDA:", "")
                .replace("_", "/");

        if (pair.length === 6) {

            return pair.slice(0, 3) +
                "/" +
                pair.slice(3);

        }

        return pair;

    }

    return getTicker(value);

}


/* =========================================================
   NUMBER HELPERS
   ========================================================= */

function num(value) {

    const n = Number(value);

    return Number.isFinite(n)
        ? n
        : null;

}


function roundPrice(value, digits = 5) {

    if (!Number.isFinite(value)) {

        return null;

    }

    return Number(
        value.toFixed(digits)
    );

}


function getPriceDigits(price) {

    if (!Number.isFinite(price)) {

        return 2;

    }

    if (price >= 1000) {

        return 2;

    }

    if (price >= 100) {

        return 2;

    }

    if (price >= 10) {

        return 3;

    }

    if (price >= 1) {

        return 4;

    }

    return 6;

}


/* =========================================================
   FETCH
   ========================================================= */

async function fetchJson(url) {

    const response =
        await fetch(url, {

            method: "GET",

            cache: "no-store",

            headers: {

                "Accept":
                    "application/json"

            }

        });


    if (!response.ok) {

        throw new Error(
            `HTTP ${response.status}`
        );

    }


    const data =
        await response.json();


    return data;

}


/* =========================================================
   FETCH BINANCE CANDLES
   ========================================================= */

async function fetchBinanceCandles(
    symbol,
    timeframe
) {

    const binanceSymbol =
        getBinanceSymbol(symbol);

    const interval =
        getBinanceInterval(timeframe);

    const url =
        "https://api.binance.com/api/v3/klines" +

        "?symbol=" +
        encodeURIComponent(binanceSymbol) +

        "&interval=" +
        encodeURIComponent(interval) +

        "&limit=" +
        SIGNAL_ENGINE_CONFIG.candleLimit;


    engineLog(
        "Binance request:",
        url
    );


    const data =
        await fetchJson(url);


    if (!Array.isArray(data)) {

        throw new Error(
            "Invalid Binance candle response"
        );

    }


    return data.map(row => ({

        time: Number(row[0]),

        open: Number(row[1]),

        high: Number(row[2]),

        low: Number(row[3]),

        close: Number(row[4]),

        volume: Number(row[5])

    }));

}


/* =========================================================
   FETCH TWELVE DATA CANDLES
   ========================================================= */

async function fetchTwelveDataCandles(
    symbol,
    timeframe
) {

    const apiKey =
        SIGNAL_ENGINE_CONFIG
            .twelveDataApiKey;


    if (!apiKey) {

        throw new Error(
            "Twelve Data API key not configured"
        );

    }


    const tdSymbol =
        getTwelveSymbol(symbol);

    const interval =
        getTwelveInterval(timeframe);


    const params =
        new URLSearchParams({

            symbol: tdSymbol,

            interval: interval,

            outputsize:
                String(
                    SIGNAL_ENGINE_CONFIG
                        .candleLimit
                ),

            apikey: apiKey

        });


    const url =
        "https://api.twelvedata.com/time_series?" +
        params.toString();


    engineLog(
        "Twelve Data request:",
        tdSymbol,
        interval
    );


    const data =
        await fetchJson(url);


    if (
        data.status === "error" ||
        data.code
    ) {

        throw new Error(
            data.message ||
            "Twelve Data API error"
        );

    }


    if (!Array.isArray(data.values)) {

        throw new Error(
            "No candle data returned"
        );

    }


    return data.values

        .map(row => ({

            time:
                new Date(
                    row.datetime
                ).getTime(),

            open:
                Number(row.open),

            high:
                Number(row.high),

            low:
                Number(row.low),

            close:
                Number(row.close),

            volume:
                Number(row.volume || 0)

        }))

        .reverse();

}


/* =========================================================
   UNIVERSAL CANDLE FETCHER
   ========================================================= */

async function fetchCandles(
    symbol,
    timeframe
) {

    const value =
        cleanSymbol(symbol);

    const tf =
        normalizeTimeframe(timeframe);


    if (isCrypto(value)) {

        return await fetchBinanceCandles(
            value,
            tf
        );

    }


    return await fetchTwelveDataCandles(
        value,
        tf
    );

}


/* =========================================================
   VALIDATE CANDLES
   ========================================================= */

function validateCandles(candles) {

    if (
        !Array.isArray(candles) ||
        candles.length < 30
    ) {

        return false;

    }


    return candles.every(c => (

        Number.isFinite(c.open) &&

        Number.isFinite(c.high) &&

        Number.isFinite(c.low) &&

        Number.isFinite(c.close)

    ));

}


/* =========================================================
   ATR
   ========================================================= */

function calculateATR(
    candles,
    period = 14
) {

    if (
        !Array.isArray(candles) ||
        candles.length <= period
    ) {

        return null;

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


        const tr = Math.max(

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


    if (trs.length < period) {

        return null;

    }


    const recent =
        trs.slice(-period);


    return recent.reduce(
        (a, b) => a + b,
        0
    ) / recent.length;

}


/* =========================================================
   EMA
   ========================================================= */

function calculateEMA(
    candles,
    period = 20
) {

    if (
        !Array.isArray(candles) ||
        candles.length < period
    ) {

        return null;

    }


    const closes =
        candles.map(c => c.close);


    const multiplier =
        2 / (period + 1);


    let ema =
        closes
            .slice(0, period)
            .reduce(
                (a, b) => a + b,
                0
            ) / period;


    for (
        let i = period;
        i < closes.length;
        i++
    ) {

        ema =
            (
                closes[i] -
                ema
            ) *
            multiplier +
            ema;

    }


    return ema;

}


/* =========================================================
   MARKET TREND
   ========================================================= */

function detectTrend(candles) {

    if (
        !Array.isArray(candles) ||
        candles.length < 50
    ) {

        return "NEUTRAL";

    }


    const ema20 =
        calculateEMA(
            candles,
            20
        );

    const ema50 =
        calculateEMA(
            candles,
            50
        );

    const last =
        candles[candles.length - 1];


    if (
        ema20 !== null &&
        ema50 !== null
    ) {

        if (
            last.close > ema20 &&
            ema20 > ema50
        ) {

            return "BULLISH";

        }


        if (
            last.close < ema20 &&
            ema20 < ema50
        ) {

            return "BEARISH";

        }

    }


    return "NEUTRAL";

}


/* =========================================================
   SWING HIGH / LOW
   ========================================================= */

function isSwingHigh(
    candles,
    index,
    strength = 2
) {

    if (
        index < strength ||
        index >= candles.length - strength
    ) {

        return false;

    }


    const high =
        candles[index].high;


    for (
        let i = 1;
        i <= strength;
        i++
    ) {

        if (
            high <=
            candles[index - i].high
        ) {

            return false;

        }


        if (
            high <=
            candles[index + i].high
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
        index >= candles.length - strength
    ) {

        return false;

    }


    const low =
        candles[index].low;


    for (
        let i = 1;
        i <= strength;
        i++
    ) {

        if (
            low >=
            candles[index - i].low
        ) {

            return false;

        }


        if (
            low >=
            candles[index + i].low
        ) {

            return false;

        }

    }


    return true;

}


/* =========================================================
   STRUCTURE POINTS
   ========================================================= */

function getStructurePoints(candles) {

    const highs = [];

    const lows = [];


    for (
        let i = 2;
        i < candles.length - 2;
        i++
    ) {

        if (
            isSwingHigh(
                candles,
                i,
                2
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
                2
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
   BOS
   ========================================================= */

function detectBOS(candles) {

    const structure =
        getStructurePoints(candles);


    const last =
        candles[candles.length - 1];


    const previousHigh =
        structure.highs.length
            ? structure.highs[
                structure.highs.length - 1
              ]
            : null;


    const previousLow =
        structure.lows.length
            ? structure.lows[
                structure.lows.length - 1
              ]
            : null;


    if (
        previousHigh &&
        last.close >
        previousHigh.price
    ) {

        return {

            detected: true,

            direction: "BULLISH",

            level:
                previousHigh.price

        };

    }


    if (
        previousLow &&
        last.close <
        previousLow.price
    ) {

        return {

            detected: true,

            direction: "BEARISH",

            level:
                previousLow.price

        };

    }


    return {

        detected: false,

        direction: "NEUTRAL",

        level: null

    };

}


/* =========================================================
   LIQUIDITY SWEEP
   ========================================================= */

function detectLiquiditySweep(
    candles
) {

    const n =
        candles.length;


    if (n < 10) {

        return {

            detected: false,

            direction: "NEUTRAL",

            level: null

        };

    }


    const last =
        candles[n - 1];


    const lookback =
        candles.slice(
            Math.max(0, n - 10),
            n - 1
        );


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


    /*
       Bearish liquidity sweep:
       price trades above previous high
       but closes back below it.
    */

    if (
        last.high >
        previousHigh &&
        last.close <
        previousHigh
    ) {

        return {

            detected: true,

            direction: "BEARISH",

            level: previousHigh

        };

    }


    /*
       Bullish liquidity sweep:
       price trades below previous low
       but closes back above it.
    */

    if (
        last.low <
        previousLow &&
        last.close >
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

        direction: "NEUTRAL",

        level: null

    };

}


/* =========================================================
   MSS / CHOCH
   ========================================================= */

function detectMSS(
    candles
) {

    if (candles.length < 30) {

        return {

            detected: false,

            direction: "NEUTRAL"

        };

    }


    const structure =
        getStructurePoints(candles);


    if (
        structure.highs.length < 2 ||
        structure.lows.length < 2
    ) {

        return {

            detected: false,

            direction: "NEUTRAL"

        };

    }


    const lastHigh =
        structure.highs[
            structure.highs.length - 1
        ];

    const prevHigh =
        structure.highs[
            structure.highs.length - 2
        ];


    const lastLow =
        structure.lows[
            structure.lows.length - 1
        ];

    const prevLow =
        structure.lows[
            structure.lows.length - 2
        ];


    const current =
        candles[candles.length - 1];


    if (
        lastHigh.price >
        prevHigh.price &&
        current.close >
        lastHigh.price
    ) {

        return {

            detected: true,

            direction: "BULLISH"

        };

    }


    if (
        lastLow.price <
        prevLow.price &&
        current.close <
        lastLow.price
    ) {

        return {

            detected: true,

            direction: "BEARISH"

        };

    }


    return {

        detected: false,

        direction: "NEUTRAL"

    };

}


/* =========================================================
   DISPLACEMENT
   ========================================================= */

function detectDisplacement(
    candles
) {

    if (candles.length < 20) {

        return {

            detected: false,

            direction: "NEUTRAL",

            strength: 0

        };

    }


    const atr =
        calculateATR(
            candles,
            14
        );


    if (!atr) {

        return {

            detected: false,

            direction: "NEUTRAL",

            strength: 0

        };

    }


    const last =
        candles[candles.length - 1];


    const body =
        Math.abs(
            last.close -
            last.open
        );


    const range =
        last.high -
        last.low;


    const bodyRatio =
        range > 0
            ? body / range
            : 0;


    const strength =
        body / atr;


    const bullish =
        last.close >
        last.open;


    const bearish =
        last.close <
        last.open;


    if (
        strength >= 1.5 &&
        bodyRatio >= 0.65
    ) {

        return {

            detected: true,

            direction:
                bullish
                    ? "BULLISH"
                    : bearish
                        ? "BEARISH"
                        : "NEUTRAL",

            strength

        };

    }


    return {

        detected: false,

        direction: "NEUTRAL",

        strength

    };

}


/* =========================================================
   FVG
   ========================================================= */

function detectFVG(
    candles
) {

    if (candles.length < 5) {

        return {

            detected: false,

            direction: "NEUTRAL",

            zone: null

        };

    }


    const n =
        candles.length;


    const a =
        candles[n - 3];

    const b =
        candles[n - 2];

    const c =
        candles[n - 1];


    /*
       Bullish FVG:
       candle A high < candle C low
    */

    if (
        a.high <
        c.low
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


    /*
       Bearish FVG:
       candle A low > candle C high
    */

    if (
        a.low >
        c.high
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

        direction: "NEUTRAL",

        zone: null

    };

}


/* =========================================================
   ORDER BLOCK
   ========================================================= */

function detectOrderBlock(
    candles
) {

    if (candles.length < 10) {

        return {

            detected: false,

            direction: "NEUTRAL",

            zone: null

        };

    }


    const displacement =
        detectDisplacement(
            candles
        );


    if (!displacement.detected) {

        return {

            detected: false,

            direction: "NEUTRAL",

            zone: null

        };

    }


    const index =
        candles.length - 2;


    const candle =
        candles[index];


    /*
       Bullish OB:
       Last bearish candle before bullish displacement.
    */

    if (
        displacement.direction ===
        "BULLISH"
    ) {

        for (
            let i = index;
            i >= Math.max(0, index - 5);
            i--
        ) {

            const c =
                candles[i];

            if (
                c.close <
                c.open
            ) {

                return {

                    detected: true,

                    direction: "BULLISH",

                    zone: {

                        low: c.low,

                        high: c.open

                    }

                };

            }

        }

    }


    /*
       Bearish OB:
       Last bullish candle before bearish displacement.
    */

    if (
        displacement.direction ===
        "BEARISH"
    ) {

        for (
            let i = index;
            i >= Math.max(0, index - 5);
            i--
        ) {

            const c =
                candles[i];

            if (
                c.close >
                c.open
            ) {

                return {

                    detected: true,

                    direction: "BEARISH",

                    zone: {

                        low: c.open,

                        high: c.high

                    }

                };

            }

        }

    }


    return {

        detected: false,

        direction: "NEUTRAL",

        zone: null

    };

}


/* =========================================================
   CONFIRMATION
   ========================================================= */

function detectConfirmation(
    candles,
    direction
) {

    if (candles.length < 5) {

        return false;

    }


    const last =
        candles[candles.length - 1];


    const previous =
        candles[candles.length - 2];


    if (
        direction === "BULLISH"
    ) {

        return (

            last.close >
            last.open &&

            last.close >
            previous.high

        );

    }


    if (
        direction === "BEARISH"
    ) {

        return (

            last.close <
            last.open &&

            last.close <
            previous.low

        );

    }


    return false;

}


/* =========================================================
   SUPPLY / DEMAND ZONES
   ========================================================= */

function detectZones(
    candles
) {

    const demand = [];

    const supply = [];


    if (candles.length < 30) {

        return {

            demand,

            supply

        };

    }


    const structure =
        getStructurePoints(
            candles
        );


    /*
       Recent swing lows = demand.
    */

    structure.lows
        .slice(-3)
        .reverse()
        .forEach((point, index) => {

            const candle =
                candles[point.index];

            demand.push({

                id:
                    `D${index + 1}`,

                low:
                    candle.low,

                high:
                    Math.max(
                        candle.open,
                        candle.close
                    ),

                score: 0,

                status:
                    "WAITING"

            });

        });


    /*
       Recent swing highs = supply.
    */

    structure.highs
        .slice(-3)
        .reverse()
        .forEach((point, index) => {

            const candle =
                candles[point.index];

            supply.push({

                id:
                    `S${index + 1}`,

                low:
                    Math.min(
                        candle.open,
                        candle.close
                    ),

                high:
                    candle.high,

                score: 0,

                status:
                    "WAITING"

            });

        });


    return {

        demand,

        supply

    };

}


/* =========================================================
   ZONE DISTANCE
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

    if (priceInsideZone(price, zone)) {

        return 0;

    }


    if (price < zone.low) {

        return zone.low - price;

    }


    return price - zone.high;

}


/* =========================================================
   NEAREST ZONE
   ========================================================= */

function getNearestZone(
    price,
    zones
) {

    if (
        !Number.isFinite(price) ||
        !Array.isArray(zones) ||
        !zones.length
    ) {

        return null;

    }


    return zones
        .slice()
        .sort(
            (a, b) =>
                zoneDistance(price, a) -
                zoneDistance(price, b)
        )[0];

}


/* =========================================================
   DIRECTION SCORE
   ========================================================= */

function calculateDirection(
    analysis
) {

    let bullish = 0;

    let bearish = 0;


    const add = (
        result,
        points = 1
    ) => {

        if (!result) {

            return;

        }


        if (
            result.direction ===
            "BULLISH"
        ) {

            bullish += points;

        }


        if (
            result.direction ===
            "BEARISH"
        ) {

            bearish += points;

        }

    };


    add(
        analysis.liquiditySweep,
        2
    );

    add(
        analysis.mss,
        2
    );

    add(
        analysis.bos,
        1
    );

    add(
        analysis.fvg,
        1
    );

    add(
        analysis.displacement,
        1
    );

    add(
        analysis.orderBlock,
        1
    );


    if (
        analysis.htfTrend ===
        "BULLISH"
    ) {

        bullish += 2;

    }


    if (
        analysis.htfTrend ===
        "BEARISH"
    ) {

        bearish += 2;

    }


    if (
        analysis.confirmation ===
        "BULLISH"
    ) {

        bullish += 1;

    }


    if (
        analysis.confirmation ===
        "BEARISH"
    ) {

        bearish += 1;

    }


    if (
        bullish >
        bearish
    ) {

        return {

            direction: "BULLISH",

            score:
                Math.min(
                    10,
                    bullish
                )

        };

    }


    if (
        bearish >
        bullish
    ) {

        return {

            direction: "BEARISH",

            score:
                Math.min(
                    10,
                    bearish
                )

        };

    }


    return {

        direction: "NEUTRAL",

        score:
            Math.min(
                10,
                Math.max(
                    bullish,
                    bearish
                )
            )

    };

}


/* =========================================================
   ENTRY / SL / TP
   ========================================================= */

function calculateTradeLevels(
    candles,
    direction
) {

    const last =
        candles[candles.length - 1];


    const price =
        last.close;


    const atr =
        calculateATR(
            candles,
            14
        );


    if (!atr) {

        return {

            entry: price,

            stopLoss: null,

            takeProfit: null

        };

    }


    const buffer =
        atr * 0.25;


    if (
        direction === "BULLISH"
    ) {

        const stopLoss =
            price -
            atr -
            buffer;


        const risk =
            price -
            stopLoss;


        const takeProfit =
            price +
            risk *
            SIGNAL_ENGINE_CONFIG.rr;


        return {

            entry: price,

            stopLoss,

            takeProfit

        };

    }


    if (
        direction === "BEARISH"
    ) {

        const stopLoss =
            price +
            atr +
            buffer;


        const risk =
            stopLoss -
            price;


        const takeProfit =
            price -
            risk *
            SIGNAL_ENGINE_CONFIG.rr;


        return {

            entry: price,

            stopLoss,

            takeProfit

        };

    }


    return {

        entry: price,

        stopLoss: null,

        takeProfit: null

    };

}


/* =========================================================
   MAIN ANALYSIS
   ========================================================= */

function analyzeMarket(
    candles,
    htfCandles
) {

    if (!validateCandles(candles)) {

        throw new Error(
            "Not enough candle data"
        );

    }


    const last =
        candles[candles.length - 1];


    const liquiditySweep =
        detectLiquiditySweep(
            candles
        );


    const mss =
        detectMSS(
            candles
        );


    const bos =
        detectBOS(
            candles
        );


    const fvg =
        detectFVG(
            candles
        );


    const displacement =
        detectDisplacement(
            candles
        );


    const orderBlock =
        detectOrderBlock(
            candles
        );


    const htfTrend =
        detectTrend(
            htfCandles &&
            htfCandles.length
                ? htfCandles
                : candles
        );


    let confirmation =
        null;


    if (
        liquiditySweep.detected
    ) {

        confirmation =
            detectConfirmation(
                candles,
                liquiditySweep.direction
            )
                ? liquiditySweep.direction
                : null;

    }


    if (!confirmation) {

        if (
            bos.detected
        ) {

            confirmation =
                detectConfirmation(
                    candles,
                    bos.direction
                )
                    ? bos.direction
                    : null;

        }

    }


    const analysis = {

        liquiditySweep,

        mss,

        bos,

        fvg,

        displacement,

        orderBlock,

        htfTrend,

        confirmation

    };


    const direction =
        calculateDirection(
            analysis
        );


    let signal =
        "WAITING";


    if (
        direction.direction ===
        "BULLISH" &&
        direction.score >=
        SIGNAL_ENGINE_CONFIG.scoreForSignal
    ) {

        signal = "BUY";

    }


    if (
        direction.direction ===
        "BEARISH" &&
        direction.score >=
        SIGNAL_ENGINE_CONFIG.scoreForSignal
    ) {

        signal = "SELL";

    }


    const trade =
        calculateTradeLevels(
            candles,
            direction.direction
        );


    const zones =
        detectZones(
            candles
        );


    const allZones = [

        ...zones.demand.map(
            z => ({
                ...z,
                type: "DEMAND"
            })
        ),

        ...zones.supply.map(
            z => ({
                ...z,
                type: "SUPPLY"
            })
        )

    ];


    const nearest =
        getNearestZone(
            last.close,
            allZones
        );


    return {

        signal,

        score:
            direction.score,

        direction:
            direction.direction,

        price:
            last.close,

        entry:
            trade.entry,

        stopLoss:
            trade.stopLoss,

        takeProfit:
            trade.takeProfit,

        rr:
            SIGNAL_ENGINE_CONFIG.rr,

        analysis,

        zones,

        nearestZone:
            nearest

    };

}


/* =========================================================
   HISTORY
   ========================================================= */

function addHistory(result) {

    if (!result) {

        return;

    }


    if (
        result.signal ===
        "WAITING"
    ) {

        return;

    }


    const item = {

        time:
            new Date().toISOString(),

        symbol:
            SignalEngineState.symbol,

        timeframe:
            SignalEngineState.timeframe,

        signal:
            result.signal,

        score:
            result.score,

        entry:
            result.entry,

        stopLoss:
            result.stopLoss,

        takeProfit:
            result.takeProfit

    };


    const previous =
        SignalEngineState.history[0];


    if (
        previous &&
        previous.signal === item.signal &&
        previous.symbol === item.symbol &&
        previous.timeframe === item.timeframe
    ) {

        return;

    }


    SignalEngineState.history
        .unshift(item);


    SignalEngineState.history =
        SignalEngineState.history
            .slice(0, 20);


    saveHistory();

}


/* =========================================================
   LOCAL STORAGE
   ========================================================= */

function saveHistory() {

    try {

        localStorage.setItem(

            "myTradingBotAlertHistory",

            JSON.stringify(
                SignalEngineState.history
            )

        );

    } catch (error) {

        engineLog(
            "Could not save history",
            error
        );

    }

}


function loadHistory() {

    try {

        const value =
            localStorage.getItem(
                "myTradingBotAlertHistory"
            );


        if (value) {

            const data =
                JSON.parse(value);


            if (Array.isArray(data)) {

                SignalEngineState.history =
                    data.slice(0, 20);

            }

        }

    } catch (error) {

        engineLog(
            "Could not load history",
            error
        );

    }

}


/* =========================================================
   UI UPDATE
   ========================================================= */

function dispatchEngineEvent(
    name,
    detail
) {

    try {

        window.dispatchEvent(

            new CustomEvent(
                name,
                {
                    detail
                }
            )

        );

    } catch (error) {

        engineLog(
            "Event error:",
            error
        );

    }

}


function sendUIUpdate() {

    const state = {

        ...SignalEngineState,

        displaySymbol:
            getTicker(
                SignalEngineState.symbol
            )

    };


    dispatchEngineEvent(
        "tradingBotEngineUpdate",
        state
    );

}


/* =========================================================
   RUN ANALYSIS
   ========================================================= */

async function runSignalEngine() {

    if (
        SignalEngineState.running
    ) {

        return;

    }


    SignalEngineState.running =
        true;

    SignalEngineState.error =
        null;


    sendUIUpdate();


    try {

        const symbol =
            SignalEngineState.symbol;

        const timeframe =
            SignalEngineState.timeframe;


        engineLog(
            "Analyzing:",
            symbol,
            timeframe
        );


        const candles =
            await fetchCandles(
                symbol,
                timeframe
            );


        SignalEngineState.candles =
            candles;


        /*
           HTF analysis
        */

        const htf =
            SIGNAL_ENGINE_CONFIG
                .htfMap[timeframe] ||
            timeframe;


        let htfCandles =
            candles;


        try {

            htfCandles =
                await fetchCandles(
                    symbol,
                    htf
                );

        } catch (htfError) {

            engineLog(
                "HTF data unavailable:",
                htfError
            );

        }


        SignalEngineState.htfCandles =
            htfCandles;


        const result =
            analyzeMarket(
                candles,
                htfCandles
            );


        const digits =
            getPriceDigits(
                result.price
            );


        SignalEngineState.signal =
            result.signal;


        SignalEngineState.score =
            result.score;


        SignalEngineState.price =
            roundPrice(
                result.price,
                digits
            );


        SignalEngineState.entry =
            roundPrice(
                result.entry,
                digits
            );


        SignalEngineState.stopLoss =
            roundPrice(
                result.stopLoss,
                digits
            );


        SignalEngineState.takeProfit =
            roundPrice(
                result.takeProfit,
                digits
            );


        SignalEngineState.rr =
            result.rr;


        SignalEngineState.analysis =
            result.analysis;


        SignalEngineState.zones =
            result.zones;


        SignalEngineState.nearestZone =
            result.nearestZone;


        SignalEngineState.lastUpdate =
            Date.now();


        addHistory(
            result
        );


        engineLog(
            "Analysis complete:",
            result
        );


        dispatchEngineEvent(
            "tradingBotSignal",
            result
        );


    } catch (error) {

        SignalEngineState.error =
            error.message ||
            String(error);


        engineLog(
            "Engine error:",
            error
        );

    } finally {

        SignalEngineState.running =
            false;


        sendUIUpdate();

    }

}


/* =========================================================
   SET SYMBOL
   ========================================================= */

function setEngineSymbol(
    symbol
) {

    const value =
        cleanSymbol(symbol);


    if (!value) {

        return;

    }


    SignalEngineState.symbol =
        value;


    SignalEngineState.signal =
        "WAITING";


    SignalEngineState.score =
        0;


    SignalEngineState.error =
        null;


    sendUIUpdate();


    runSignalEngine();

}


/* =========================================================
   SET TIMEFRAME
   ========================================================= */

function setEngineTimeframe(
    timeframe
) {

    SignalEngineState.timeframe =
        normalizeTimeframe(
            timeframe
        );


    SignalEngineState.signal =
        "WAITING";


    SignalEngineState.score =
        0;


    SignalEngineState.error =
        null;


    sendUIUpdate();


    runSignalEngine();

}


/* =========================================================
   START ENGINE
   ========================================================= */

function startSignalEngine(
    symbol,
    timeframe
) {

    if (symbol) {

        SignalEngineState.symbol =
            cleanSymbol(symbol);

    }


    if (timeframe) {

        SignalEngineState.timeframe =
            normalizeTimeframe(
                timeframe
            );

    }


    loadHistory();


    SignalEngineState.running =
        false;


    sendUIUpdate();


    runSignalEngine();


    /*
       Refresh market analysis
       every 30 seconds.
    */

    if (
        !window.__myTradingBotEngineTimer
    ) {

        window.__myTradingBotEngineTimer =
            setInterval(

                () => {

                    runSignalEngine();

                },

                SIGNAL_ENGINE_CONFIG.refreshMs

            );

    }


    engineLog(
        "Signal engine started."
    );

}


/* =========================================================
   PUBLIC API
   ========================================================= */

window.MyTradingBotEngine = {

    start:
        startSignalEngine,

    run:
        runSignalEngine,

    setSymbol:
        setEngineSymbol,

    setTimeframe:
        setEngineTimeframe,

    getState:
        () => ({
            ...SignalEngineState
        }),

    getHistory:
        () =>
            SignalEngineState.history.slice(),

    config:
        SIGNAL_ENGINE_CONFIG

};


/* =========================================================
   AUTO CONNECT TO EXISTING INDEX.HTML
   ========================================================= */

function connectToExistingWebsite() {

    /*
       These IDs are compatible with the
       current My Trading Bot UI.
    */

    const signalValue =
        document.getElementById(
            "signalValue"
        );


    const scoreValue =
        document.getElementById(
            "scoreValue"
        );


    const currentPrice =
        document.getElementById(
            "currentPrice"
        );


    const nearestZone =
        document.getElementById(
            "nearestZone"
        );


    const zoneStatus =
        document.getElementById(
            "zoneStatus"
        );


    const magnetStatus =
        document.getElementById(
            "magnetStatus"
        );


    const symbolValue =
        document.getElementById(
            "symbolValue"
        );


    /*
       Update website when engine
       produces a result.
    */

    window.addEventListener(

        "tradingBotSignal",

        event => {

            const result =
                event.detail;


            if (!result) {

                return;

            }


            if (signalValue) {

                signalValue.textContent =
                    result.signal;

                signalValue.classList
                    .remove(
                        "waiting"
                    );

            }


            if (scoreValue) {

                scoreValue.textContent =
                    `${result.score}/10`;

            }


            if (currentPrice) {

                currentPrice.textContent =
                    result.price ?? "--";

            }


            if (nearestZone) {

                if (
                    result.nearestZone
                ) {

                    nearestZone.textContent =
                        result.nearestZone.id;

                } else {

                    nearestZone.textContent =
                        "--";

                }

            }


            if (zoneStatus) {

                if (
                    result.nearestZone &&
                    priceInsideZone(
                        result.price,
                        result.nearestZone
                    )
                ) {

                    zoneStatus.textContent =
                        "PRICE IN ZONE";

                } else {

                    zoneStatus.textContent =
                        "WAITING";

                }

            }


            if (magnetStatus) {

                magnetStatus.textContent =
                    result.nearestZone
                        ? result.nearestZone.type
                        : "--";

            }

        }

    );


    /*
       Update symbol and timeframe
       whenever the existing website
       sends them.
    */

    window.addEventListener(

        "tradingBotSetSymbol",

        event => {

            if (
                event.detail &&
                event.detail.symbol
            ) {

                setEngineSymbol(
                    event.detail.symbol
                );

            }

        }

    );


    window.addEventListener(

        "tradingBotSetTimeframe",

        event => {

            if (
                event.detail &&
                event.detail.timeframe
            ) {

                setEngineTimeframe(
                    event.detail.timeframe
                );

            }

        }

    );


    /*
       If index.html already contains
       current selected values, use them.
    */

    const selected =
        document.getElementById(
            "selectedSymbol"
        );


    if (
        selected &&
        selected.textContent.trim()
    ) {

        SignalEngineState.symbol =
            cleanSymbol(
                selected.textContent
            );

    }


    const timeframeElement =
        document.getElementById(
            "timeframeSelect"
        );


    if (
        timeframeElement &&
        timeframeElement.value
    ) {

        SignalEngineState.timeframe =
            normalizeTimeframe(
                timeframeElement.value
            );

    }

}


/* =========================================================
   INITIALIZE
   ========================================================= */

if (
    document.readyState ===
    "loading"
) {

    document.addEventListener(

        "DOMContentLoaded",

        () => {

            connectToExistingWebsite();

            startSignalEngine(
                SignalEngineState.symbol,
                SignalEngineState.timeframe
            );

        }

    );

} else {

    connectToExistingWebsite();

    startSignalEngine(
        SignalEngineState.symbol,
        SignalEngineState.timeframe
    );

}


/* =========================================================
   END
   ========================================================= */
