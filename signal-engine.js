/**
 * Owajid TRADING BOT
 * SIGNAL ENGINE
 * Cloudflare Worker
 *
 * Supports:
 * Crypto  -> Binance
 * Gold    -> Yahoo Finance
 * Oil     -> Yahoo Finance
 * Forex   -> Yahoo Finance
 *
 * Timeframes:
 * 1M, 3M, 5M, 15M, 30M, 1H, 2H, 4H, 1D
 *
 * Analysis:
 * Liquidity Sweep
 * MSS / CHOCH
 * BOS
 * Order Block
 * FVG
 * Displacement
 * HTF Trend
 * Confirmation
 * Supply / Demand
 */

const CONFIG = {
    CANDLE_LIMIT: 250,
    MIN_CANDLES: 80,

    BINANCE_API:
        "https://api.binance.com/api/v3/klines",

    YAHOO_API:
        "https://query1.finance.yahoo.com/v8/finance/chart/",

    CACHE_SECONDS: 15
};


/* =========================================================
   CORS
========================================================= */

function corsHeaders() {
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers":
            "Content-Type, Authorization",
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
    };
}


/* =========================================================
   JSON RESPONSE
========================================================= */

function json(data, status = 200) {
    return new Response(
        JSON.stringify(data, null, 2),
        {
            status,
            headers: corsHeaders()
        }
    );
}


/* =========================================================
   TIMEFRAME MAP
========================================================= */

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


const YAHOO_INTERVALS = {
    "1M": "1m",
    "5M": "5m",
    "15M": "15m",
    "30M": "30m",
    "1H": "60m",
    "2H": "60m",
    "4H": "60m",
    "1D": "1d"
};


/* =========================================================
   YAHOO RANGE
========================================================= */

function yahooRange(timeframe) {

    switch (timeframe) {

        case "1M":
            return "5d";

        case "5M":
        case "15M":
        case "30M":
            return "1mo";

        case "1H":
        case "2H":
        case "4H":
            return "6mo";

        case "1D":
            return "2y";

        default:
            return "1mo";
    }
}


/* =========================================================
   SYMBOL NORMALIZATION
========================================================= */

function normalizeSymbol(input) {

    if (!input) {
        return "BINANCE:BTCUSDT";
    }

    let symbol =
        String(input)
            .trim()
            .toUpperCase();

    return symbol;
}


/* =========================================================
   DISPLAY SYMBOL
========================================================= */

function displaySymbol(symbol) {

    if (symbol.includes(":")) {
        return symbol.split(":").pop();
    }

    return symbol;
}


/* =========================================================
   DETECT MARKET
========================================================= */

function detectMarket(symbol) {

    if (symbol.startsWith("BINANCE:")) {
        return "CRYPTO";
    }

    if (
        symbol === "OANDA:XAUUSD" ||
        symbol === "TVC:GOLD" ||
        symbol.includes("XAUUSD")
    ) {
        return "GOLD";
    }

    if (
        symbol === "TVC:USOIL" ||
        symbol === "TVC:WTI" ||
        symbol.includes("USOIL") ||
        symbol.includes("WTI")
    ) {
        return "OIL";
    }

    if (
        symbol.startsWith("OANDA:")
    ) {
        return "FOREX";
    }

    return "UNKNOWN";
}


/* =========================================================
   YAHOO SYMBOL MAP
========================================================= */

function yahooSymbol(symbol) {

    const clean =
        symbol
            .replace("OANDA:", "")
            .replace("TVC:", "");

    if (
        clean === "XAUUSD" ||
        clean === "GOLD"
    ) {
        return "XAUUSD=X";
    }

    if (
        clean === "USOIL" ||
        clean === "WTI"
    ) {
        return "CL=F";
    }

    if (
        clean === "BRENT"
    ) {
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

    if (forexPairs.includes(clean)) {
        return clean + "=X";
    }

    return clean;
}


/* =========================================================
   FETCH BINANCE CANDLES
========================================================= */

async function fetchBinance(symbol, timeframe) {

    const clean =
        symbol
            .replace("BINANCE:", "")
            .toUpperCase();

    const interval =
        BINANCE_INTERVALS[timeframe] ||
        "15m";

    const url =
        `${CONFIG.BINANCE_API}` +
        `?symbol=${encodeURIComponent(clean)}` +
        `&interval=${interval}` +
        `&limit=${CONFIG.CANDLE_LIMIT}`;

    const response =
        await fetch(url, {
            headers: {
                "User-Agent":
                    "My-Trading-Bot/1.0"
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

    return data.map(c => ({

        time: Number(c[0]),

        open: Number(c[1]),
        high: Number(c[2]),
        low: Number(c[3]),
        close: Number(c[4]),
        volume: Number(c[5])

    }));
}


/* =========================================================
   FETCH YAHOO CANDLES
========================================================= */

async function fetchYahoo(symbol, timeframe) {

    const yahoo =
        yahooSymbol(symbol);

    const interval =
        YAHOO_INTERVALS[timeframe] ||
        "15m";

    const range =
        yahooRange(timeframe);

    const url =
        `${CONFIG.YAHOO_API}` +
        `${encodeURIComponent(yahoo)}` +
        `?interval=${interval}` +
        `&range=${range}` +
        `&events=history`;

    const response =
        await fetch(url, {
            headers: {
                "User-Agent":
                    "Mozilla/5.0"
            }
        });

    if (!response.ok) {

        throw new Error(
            `Yahoo API error: ${response.status}`
        );
    }

    const result =
        await response.json();

    const chart =
        result &&
        result.chart &&
        result.chart.result &&
        result.chart.result[0];

    if (!chart) {

        throw new Error(
            "Yahoo returned no market data"
        );
    }

    const timestamps =
        chart.timestamp || [];

    const quote =
        chart.indicators &&
        chart.indicators.quote &&
        chart.indicators.quote[0];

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

        const open = quote.open?.[i];
        const high = quote.high?.[i];
        const low = quote.low?.[i];
        const close = quote.close?.[i];
        const volume = quote.volume?.[i];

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

            volume:
                Number(volume || 0)

        });
    }

    return candles.slice(
        -CONFIG.CANDLE_LIMIT
    );
}


/* =========================================================
   FETCH MARKET DATA
========================================================= */

async function fetchMarketData(
    symbol,
    timeframe
) {

    const market =
        detectMarket(symbol);

    if (market === "CRYPTO") {

        return await fetchBinance(
            symbol,
            timeframe
        );
    }

    if (
        market === "GOLD" ||
        market === "OIL" ||
        market === "FOREX"
    ) {

        return await fetchYahoo(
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

function last(arr) {

    return arr[arr.length - 1];
}


function previous(arr) {

    return arr[arr.length - 2];
}


function body(c) {

    return Math.abs(
        c.close - c.open
    );
}


function range(c) {

    return c.high - c.low;
}


function upperWick(c) {

    return (
        c.high -
        Math.max(c.open, c.close)
    );
}


function lowerWick(c) {

    return (
        Math.min(c.open, c.close) -
        c.low
    );
}


function bullish(c) {

    return c.close > c.open;
}


function bearish(c) {

    return c.close < c.open;
}


/* =========================================================
   ATR
========================================================= */

function calculateATR(
    candles,
    period = 14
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

        const prev =
            candles[i - 1];

        const tr =
            Math.max(

                current.high -
                current.low,

                Math.abs(
                    current.high -
                    prev.close
                ),

                Math.abs(
                    current.low -
                    prev.close
                )

            );

        trs.push(tr);
    }

    const recent =
        trs.slice(-period);

    if (!recent.length) {
        return 0;
    }

    return (
        recent.reduce(
            (a, b) => a + b,
            0
        ) / recent.length
    );
}


/* =========================================================
   SWING HIGH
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


/* =========================================================
   SWING LOW
========================================================= */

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
   FIND SWINGS
========================================================= */

function findSwings(candles) {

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
                price: candles[i].high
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
                price: candles[i].low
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

function analyzeStructure(candles) {

    const swings =
        findSwings(candles);

    const highs =
        swings.highs;

    const lows =
        swings.lows;

    let trend = "SIDEWAYS";

    let structure = "NONE";

    if (
        highs.length >= 2 &&
        lows.length >= 2
    ) {

        const h1 =
            highs[highs.length - 2].price;

        const h2 =
            highs[highs.length - 1].price;

        const l1 =
            lows[lows.length - 2].price;

        const l2 =
            lows[lows.length - 1].price;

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
    candles,
    structure
) {

    const current =
        last(candles);

    const lookback =
        candles.slice(
            -15,
            -1
        );

    if (!lookback.length) {

        return {
            detected: false,
            direction: null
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

    /*
     * Bearish liquidity sweep:
     * price takes previous high
     * but closes back below it.
     */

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


    /*
     * Bullish liquidity sweep:
     * price takes previous low
     * but closes back above it.
     */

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

    const swings =
        structure.swings;

    if (
        swings.highs.length < 2 ||
        swings.lows.length < 2
    ) {

        return {
            detected: false,
            direction: null
        };
    }

    const current =
        last(candles);

    const previousHigh =
        swings.highs[
            swings.highs.length - 1
        ].price;

    const previousLow =
        swings.lows[
            swings.lows.length - 1
        ].price;


    if (
        current.close >
        previousHigh
    ) {

        return {
            detected: true,
            direction: "BULLISH"
        };
    }


    if (
        current.close <
        previousLow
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
   BOS
========================================================= */

function detectBOS(
    candles,
    structure
) {

    const current =
        last(candles);

    const swings =
        structure.swings;

    if (
        swings.highs.length < 2 ||
        swings.lows.length < 2
    ) {

        return {
            detected: false,
            direction: null
        };
    }

    const recentHigh =
        swings.highs[
            swings.highs.length - 1
        ].price;

    const recentLow =
        swings.lows[
            swings.lows.length - 1
        ].price;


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
            candles,
            14
        );

    if (!atr) {

        return {
            detected: false,
            direction: null
        };
    }

    const currentBody =
        body(current);

    const strong =
        currentBody >=
        atr * 1.25;

    if (!strong) {

        return {
            detected: false,
            direction: null
        };
    }


    if (bullish(current)) {

        return {
            detected: true,
            direction: "BULLISH"
        };
    }


    if (bearish(current)) {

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
        candles[candles.length - 3];

    const b =
        candles[candles.length - 2];

    const c =
        candles[candles.length - 1];


    /*
     * Bullish FVG
     */

    if (
        c.low > a.high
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
     * Bearish FVG
     */

    if (
        c.high < a.low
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
        candles.length < 8
    ) {

        return {
            detected: false,
            direction: null,
            zone: null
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
            direction: null,
            zone: null
        };
    }


    for (
        let i =
            candles.length - 5;
        i >=
            candles.length - 8;
        i--
    ) {

        const candle =
            candles[i];

        const next =
            candles[i + 1];

        if (!next) continue;


        /*
         * Bullish OB:
         * bearish candle followed by
         * strong bullish expansion.
         */

        if (
            bearish(candle) &&
            bullish(next) &&
            body(next) > atr * 0.8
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
         * Bearish OB
         */

        if (
            bullish(candle) &&
            bearish(next) &&
            body(next) > atr * 0.8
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

function findZones(candles) {

    const demand = [];
    const supply = [];

    const swings =
        findSwings(candles);


    /*
     * Demand zones
     */

    for (
        let i =
            Math.max(
                0,
                swings.lows.length - 5
            );
        i <
            swings.lows.length;
        i++
    ) {

        const index =
            swings.lows[i].index;

        const candle =
            candles[index];

        demand.push({

            low: candle.low,
            high: candle.high,

            score: 1,

            status: "WAITING"

        });
    }


    /*
     * Supply zones
     */

    for (
        let i =
            Math.max(
                0,
                swings.highs.length - 5
            );
        i <
            swings.highs.length;
        i++
    ) {

        const index =
            swings.highs[i].index;

        const candle =
            candles[index];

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
   ZONE DISTANCE
========================================================= */

function nearestZone(
    price,
    zones
) {

    let nearest = null;
    let distance = Infinity;

    for (
        const zone of zones
    ) {

        const center =
            (
                zone.low +
                zone.high
            ) / 2;

        const d =
            Math.abs(
                price - center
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
   HTF TREND
========================================================= */

function calculateHTFTrend(
    candles
) {

    if (
        candles.length < 40
    ) {
        return "SIDEWAYS";
    }

    const recent =
        candles.slice(-20);

    const older =
        candles.slice(-40, -20);

    const recentAverage =
        recent.reduce(
            (sum, c) =>
                sum + c.close,
            0
        ) / recent.length;

    const olderAverage =
        older.reduce(
            (sum, c) =>
                sum + c.close,
            0
        ) / older.length;


    const difference =
        recentAverage -
        olderAverage;

    const threshold =
        olderAverage * 0.001;


    if (
        difference > threshold
    ) {
        return "BULLISH";
    }


    if (
        difference < -threshold
    ) {
        return "BEARISH";
    }


    return "SIDEWAYS";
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

    const previous =
        previous(candles);

    if (
        !current ||
        !previous
    ) {
        return false;
    }


    /*
     * Bullish confirmation:
     * current candle closes above
     * previous candle high.
     */

    if (
        direction === "BULLISH" &&
        current.close >
            previous.high
    ) {

        return true;
    }


    /*
     * Bearish confirmation
     */

    if (
        direction === "BEARISH" &&
        current.close <
            previous.low
    ) {

        return true;
    }


    /*
     * Engulfing confirmation
     */

    if (
        direction === "BULLISH" &&
        bullish(current) &&
        bearish(previous) &&
        current.close >
            previous.open &&
        current.open <=
            previous.close
    ) {

        return true;
    }


    if (
        direction === "BEARISH" &&
        bearish(current) &&
        bullish(previous) &&
        current.close <
            previous.open &&
        current.open >=
            previous.close
    ) {

        return true;
    }


    return false;
}


/* =========================================================
   MAGNET
========================================================= */

function calculateMagnet(
    price,
    zones,
    direction
) {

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

    if (!allZones.length) {

        return {
            status: "NONE",
            zone: null
        };
    }

    let nearest = null;
    let distance = Infinity;

    for (
        const zone of allZones
    ) {

        const center =
            (
                zone.low +
                zone.high
            ) / 2;

        const d =
            Math.abs(
                price - center
            );

        if (d < distance) {

            distance = d;
            nearest = zone;
        }
    }


    if (!nearest) {

        return {
            status: "NONE",
            zone: null
        };
    }


    return {
        status:
            nearest.type === "DEMAND"
                ? "DEMAND MAGNET"
                : "SUPPLY MAGNET",

        zone: nearest
    };
}


/* =========================================================
   SCORE ENGINE
========================================================= */

function calculateScore(
    results,
    direction
) {

    let score = 0;

    const checklist = {};


    /*
     * Liquidity Sweep
     */

    checklist.liquiditySweep =
        results.liquidity.detected &&
        results.liquidity.direction ===
            direction;

    if (
        checklist.liquiditySweep
    ) {
        score++;
    }


    /*
     * MSS
     */

    checklist.mss =
        results.mss.detected &&
        results.mss.direction ===
            direction;

    if (checklist.mss) {
        score++;
    }


    /*
     * BOS
     */

    checklist.bos =
        results.bos.detected &&
        results.bos.direction ===
            direction;

    if (checklist.bos) {
        score++;
    }


    /*
     * Order Block
     */

    checklist.orderBlock =
        results.orderBlock.detected &&
        results.orderBlock.direction ===
            direction;

    if (checklist.orderBlock) {
        score++;
    }


    /*
     * FVG
     */

    checklist.fvg =
        results.fvg.detected &&
        results.fvg.direction ===
            direction;

    if (checklist.fvg) {
        score++;
    }


    /*
     * Displacement
     */

    checklist.displacement =
        results.displacement.detected &&
        results.displacement.direction ===
            direction;

    if (checklist.displacement) {
        score++;
    }


    /*
     * HTF Trend
     */

    checklist.htfTrend =
        results.htfTrend ===
        direction;

    if (checklist.htfTrend) {
        score++;
    }


    /*
     * Confirmation
     */

    checklist.confirmation =
        results.confirmation;

    if (checklist.confirmation) {
        score++;
    }


    return {
        score,
        checklist
    };
}


/* =========================================================
   SIGNAL DECISION
========================================================= */

function determineSignal(
    bullishScore,
    bearishScore
) {

    /*
     * Strong setup
     */

    if (
        bullishScore >= 6 &&
        bullishScore >
            bearishScore
    ) {

        return "BUY";
    }


    if (
        bearishScore >= 6 &&
        bearishScore >
            bullishScore
    ) {

        return "SELL";
    }


    return "WAITING";
}


/* =========================================================
   ENTRY / SL / TP
========================================================= */

function calculateTradeLevels(
    candles,
    signal
) {

    const price =
        last(candles).close;

    const atr =
        calculateATR(
            candles,
            14
        );

    if (
        !atr ||
        signal === "WAITING"
    ) {

        return {
            entry: null,
            stopLoss: null,
            takeProfit: null,
            rr: "1:3"
        };
    }


    let entry =
        price;

    let stopLoss;
    let takeProfit;


    if (
        signal === "BUY"
    ) {

        stopLoss =
            entry - atr;

        takeProfit =
            entry +
            atr * 3;

    } else {

        stopLoss =
            entry + atr;

        takeProfit =
            entry -
            atr * 3;
    }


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
   PRICE ROUNDING
========================================================= */

function roundPrice(
    price
) {

    if (
        price == null
    ) {
        return null;
    }

    if (
        price >= 1000
    ) {
        return Number(
            price.toFixed(2)
        );
    }

    if (
        price >= 1
    ) {
        return Number(
            price.toFixed(4)
        );
    }

    return Number(
        price.toFixed(6)
    );
}


/* =========================================================
   BUILD ZONE RESPONSE
========================================================= */

function formatZones(
    zones
) {

    return {

        demand:
            zones.demand.map(
                (z, index) => ({
                    name:
                        `D${index + 1}`,

                    low:
                        roundPrice(z.low),

                    high:
                        roundPrice(z.high),

                    score:
                        z.score,

                    status:
                        z.status
                })
            ),

        supply:
            zones.supply.map(
                (z, index) => ({
                    name:
                        `S${index + 1}`,

                    low:
                        roundPrice(z.low),

                    high:
                        roundPrice(z.high),

                    score:
                        z.score,

                    status:
                        z.status
                })
            )

    };
}


/* =========================================================
   FULL ANALYSIS
========================================================= */

async function analyzeMarket(
    symbol,
    timeframe
) {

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
            `Not enough candle data. Received ${candles.length}`
        );
    }


    const current =
        last(candles);


    /*
     * Market structure
     */

    const structure =
        analyzeStructure(
            candles
        );


    /*
     * Individual models
     */

    const liquidity =
        detectLiquiditySweep(
            candles,
            structure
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

    const orderBlock =
        detectOrderBlock(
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


    /*
     * HTF trend
     */

    const htfTrend =
        calculateHTFTrend(
            candles
        );


    /*
     * Bullish confirmation
     */

    const bullishConfirmation =
        detectConfirmation(
            candles,
            "BULLISH"
        );


    /*
     * Bearish confirmation
     */

    const bearishConfirmation =
        detectConfirmation(
            candles,
            "BEARISH"
        );


    /*
     * Bullish score
     */

    const bullishResults = {

        liquidity,

        mss,

        bos,

        orderBlock,

        fvg,

        displacement,

        htfTrend,

        confirmation:
            bullishConfirmation

    };


    /*
     * Bearish score
     */

    const bearishResults = {

        liquidity,

        mss,

        bos,

        orderBlock,

        fvg,

        displacement,

        htfTrend,

        confirmation:
            bearishConfirmation

    };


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
     * Final signal
     */

    const signal =
        determineSignal(
            bullishScore.score,
            bearishScore.score
        );


    /*
     * Final score
     */

    let finalScore = 0;

    if (
        signal === "BUY"
    ) {

        finalScore =
            bullishScore.score;

    } else if (
        signal === "SELL"
    ) {

        finalScore =
            bearishScore.score;

    } else {

        finalScore =
            Math.max(
                bullishScore.score,
                bearishScore.score
            );
    }


    /*
     * Supply / Demand
     */

    const zones =
        findZones(
            candles
        );


    /*
     * Nearest zone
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


    let nearest =
        null;

    if (
        nearestDemand &&
        nearestSupply
    ) {

        nearest =
            nearestDemand.distance <
            nearestSupply.distance
                ? {
                    ...nearestDemand,
                    type: "DEMAND"
                }
                : {
                    ...nearestSupply,
                    type: "SUPPLY"
                };

    } else if (
        nearestDemand
    ) {

        nearest = {
            ...nearestDemand,
            type: "DEMAND"
        };

    } else if (
        nearestSupply
    ) {

        nearest = {
            ...nearestSupply,
            type: "SUPPLY"
        };
    }


    /*
     * Magnet
     */

    const magnet =
        calculateMagnet(
            current.close,
            zones,
            signal
        );


    /*
     * Trade levels
     */

    const trade =
        calculateTradeLevels(
            candles,
            signal
        );


    /*
     * Zone status
     */

    let zoneStatus =
        "WAITING";

    if (
        nearest
    ) {

        const zoneDistance =
            nearest.distance;

        const atr =
            calculateATR(
                candles,
                14
            );

        if (
            atr &&
            zoneDistance <=
                atr * 0.5
        ) {

            zoneStatus =
                "NEAR ZONE";

        } else if (
            atr &&
            zoneDistance <=
                atr * 1.5
        ) {

            zoneStatus =
                "APPROACHING";
        }
    }


    /*
     * Strategy state
     */

    const strategy = {

        liquiditySweep:
            signal === "BUY"
                ? bullishScore.checklist.liquiditySweep
                : signal === "SELL"
                    ? bearishScore.checklist.liquiditySweep
                    : false,

        mssChoch:
            signal === "BUY"
                ? bullishScore.checklist.mss
                : signal === "SELL"
                    ? bearishScore.checklist.mss
                    : false,

        bos:
            signal === "BUY"
                ? bullishScore.checklist.bos
                : signal === "SELL"
                    ? bearishScore.checklist.bos
                    : false,

        orderBlock:
            signal === "BUY"
                ? bullishScore.checklist.orderBlock
                : signal === "SELL"
                    ? bearishScore.checklist.orderBlock
                    : false,

        fvg:
            signal === "BUY"
                ? bullishScore.checklist.fvg
                : signal === "SELL"
                    ? bearishScore.checklist.fvg
                    : false,

        displacement:
            signal === "BUY"
                ? bullishScore.checklist.displacement
                : signal === "SELL"
                    ? bearishScore.checklist.displacement
                    : false,

        htfTrend:
            signal === "BUY"
                ? bullishScore.checklist.htfTrend
                : signal === "SELL"
                    ? bearishScore.checklist.htfTrend
                    : false,

        confirmation:
            signal === "BUY"
                ? bullishScore.checklist.confirmation
                : signal === "SELL"
                    ? bearishScore.checklist.confirmation
                    : false
    };


    return {

        success: true,

        engine: {
            status: "READY",
            version: "1.0.0"
        },

        market: {
            symbol,
            displaySymbol:
                displaySymbol(symbol),

            type:
                detectMarket(symbol),

            timeframe
        },

        signal: {

            value:
                signal,

            score:
                `${finalScore}/8`,

            bullishScore:
                `${bullishScore.score}/8`,

            bearishScore:
                `${bearishScore.score}/8`,

            rr:
                trade.rr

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

        structure: {

            trend:
                structure.trend,

            structure:
                structure.structure,

            htfTrend

        },

        strategy,

        zones:
            formatZones(
                zones
            ),

        details: {

            nearestZone:
                nearest
                    ? `${nearest.type} ${roundPrice(nearest.low)} - ${roundPrice(nearest.high)}`
                    : "--",

            zoneStatus,

            magnet:
                magnet.status

        },

        raw: {

            liquiditySweep:
                liquidity,

            mss,
            bos,
            orderBlock,
            fvg,
            displacement

        },

        timestamp:
            new Date().toISOString()

    };
}


/* =========================================================
   HEALTH CHECK
========================================================= */

function healthResponse() {

    return {

        success: true,

        engine: {
            status: "READY",
            version: "1.0.0"
        },

        message:
            "My Trading Bot Signal Engine is online.",

        supportedMarkets: [
            "CRYPTO",
            "GOLD",
            "OIL",
            "FOREX"
        ],

        supportedTimeframes: [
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
        ],

        timestamp:
            new Date().toISOString()

    };
}


/* =========================================================
   REQUEST HANDLER
========================================================= */

export default {

    async fetch(
        request,
        env,
        ctx
    ) {

        /*
         * OPTIONS
         */

        if (
            request.method ===
            "OPTIONS"
        ) {

            return new Response(
                null,
                {
                    status: 204,
                    headers:
                        corsHeaders()
                }
            );
        }


        /*
         * Only GET
         */

        if (
            request.method !==
            "GET"
        ) {

            return json(
                {
                    success: false,
                    error:
                        "Only GET requests are supported."
                },
                405
            );
        }


        try {

            const url =
                new URL(
                    request.url
                );


            /*
             * Health endpoint
             *
             * /health
             */

            if (
                url.pathname ===
                "/health"
            ) {

                return json(
                    healthResponse()
                );
            }


            /*
             * API endpoint
             *
             * /api
             */

            const symbol =
                normalizeSymbol(
                    url.searchParams.get(
                        "symbol"
                    )
                );


            const timeframe =
                String(
                    url.searchParams.get(
                        "timeframe"
                    ) ||
                    "15M"
                )
                    .trim()
                    .toUpperCase();


            /*
             * Validate timeframe
             */

            const validTimeframes =
                [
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


            if (
                !validTimeframes.includes(
                    timeframe
                )
            ) {

                return json(
                    {
                        success: false,

                        error:
                            `Unsupported timeframe: ${timeframe}`,

                        supportedTimeframes:
                            validTimeframes
                    },
                    400
                );
            }


            /*
             * Analyze market
             */

            const result =
                await analyzeMarket(
                    symbol,
                    timeframe
                );


            return json(
                result
            );

        } catch (error) {

            console.error(
                "SIGNAL ENGINE ERROR:",
                error
            );


            return json(
                {

                    success: false,

                    engine: {
                        status:
                            "ERROR",

                        version:
                            "1.0.0"
                    },

                    error:
                        error?.message ||
                        "Unknown engine error",

                    timestamp:
                        new Date().toISOString()

                },
                500
            );
        }
    }

};
