// ============================================================
// OWAJID TRADING BOT - ANALYSIS API
// Cloudflare Worker
// ============================================================

const BINANCE_API = "https://api.binance.com";
const YAHOO_API = "https://query1.finance.yahoo.com";

// ------------------------------------------------------------
// CORS
// ------------------------------------------------------------

const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
};

// ------------------------------------------------------------
// RESPONSE HELPER
// ------------------------------------------------------------

function json(data, status = 200) {
    return new Response(
        JSON.stringify(data),
        {
            status,
            headers: {
                "Content-Type": "application/json",
                ...CORS_HEADERS
            }
        }
    );
}

// ------------------------------------------------------------
// OPTIONS
// ------------------------------------------------------------

function handleOptions() {
    return new Response(null, {
        status: 204,
        headers: CORS_HEADERS
    });
}

// ------------------------------------------------------------
// TIMEFRAME CONVERTER
// ------------------------------------------------------------

function normalizeTimeframe(tf) {

    if (!tf) return "15m";

    const value = String(tf)
        .trim()
        .toLowerCase();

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
        "1d": "1d",

        "w": "1w",
        "1w": "1w"
    };

    return map[value] || "15m";
}

// ------------------------------------------------------------
// SYMBOL CLEANER
// ------------------------------------------------------------

function cleanSymbol(symbol) {

    if (!symbol) {
        return "BINANCE:BTCUSDT";
    }

    return String(symbol)
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
}

// ------------------------------------------------------------
// SYMBOL INFORMATION
// ------------------------------------------------------------

function getSymbolInfo(symbol) {

    const s = cleanSymbol(symbol);

    // ---------------- CRYPTO ----------------

    if (s.startsWith("BINANCE:")) {

        return {
            type: "crypto",
            exchange: "BINANCE",
            symbol: s.replace("BINANCE:", "")
        };
    }

    // ---------------- GOLD ----------------

    if (
        s === "OANDA:XAUUSD" ||
        s === "XAUUSD" ||
        s === "OANDA:XAU_USD"
    ) {

        return {
            type: "gold",
            exchange: "OANDA",
            symbol: "XAUUSD"
        };
    }

    // ---------------- OIL ----------------

    if (
        s === "TVC:USOIL" ||
        s === "USOIL" ||
        s === "OANDA:WTICOUSD"
    ) {

        return {
            type: "oil",
            exchange: "TVC",
            symbol: "USOIL"
        };
    }

    // ---------------- FOREX ----------------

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

    if (
        forexPairs.includes(s.replace("OANDA:", ""))
    ) {

        return {
            type: "forex",
            exchange: "OANDA",
            symbol: s.replace("OANDA:", "")
        };
    }

    // ---------------- TVC ----------------

    if (s.startsWith("TVC:")) {

        return {
            type: "tvc",
            exchange: "TVC",
            symbol: s.replace("TVC:", "")
        };
    }

    // ---------------- OANDA ----------------

    if (s.startsWith("OANDA:")) {

        return {
            type: "forex",
            exchange: "OANDA",
            symbol: s.replace("OANDA:", "")
        };
    }

    // ---------------- UNKNOWN ----------------

    return {
        type: "unknown",
        exchange: "",
        symbol: s
    };
}

// ------------------------------------------------------------
// BINANCE CANDLES
// ------------------------------------------------------------

async function getBinanceCandles(symbol, timeframe) {

    const url =
        `${BINANCE_API}/api/v3/klines` +
        `?symbol=${encodeURIComponent(symbol)}` +
        `&interval=${encodeURIComponent(timeframe)}` +
        `&limit=300`;

    const response = await fetch(url, {
        headers: {
            "Accept": "application/json"
        }
    });

    if (!response.ok) {

        throw new Error(
            `Binance API error: ${response.status}`
        );
    }

    const data = await response.json();

    if (!Array.isArray(data)) {

        throw new Error(
            "Invalid Binance candle response"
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

// ------------------------------------------------------------
// YAHOO SYMBOL MAPPING
// ------------------------------------------------------------

function yahooSymbol(info) {

    if (info.type === "gold") {
        return "XAUUSD=X";
    }

    if (info.type === "oil") {
        return "CL=F";
    }

    if (info.type === "forex") {

        const pair =
            info.symbol
                .replace("_", "")
                .replace("/", "");

        return `${pair}=X`;
    }

    return null;
}

// ------------------------------------------------------------
// YAHOO INTERVAL
// ------------------------------------------------------------

function yahooInterval(timeframe) {

    const map = {

        "1m": "1m",
        "5m": "5m",
        "15m": "15m",
        "30m": "30m",
        "1h": "60m",
        "2h": "60m",
        "4h": "60m",
        "6h": "60m",
        "12h": "60m",
        "1d": "1d",
        "1w": "1wk"
    };

    return map[timeframe] || "15m";
}

// ------------------------------------------------------------
// PERIOD CALCULATOR
// ------------------------------------------------------------

function yahooPeriod(timeframe) {

    const now =
        Math.floor(Date.now() / 1000);

    let seconds;

    switch (timeframe) {

        case "1m":
            seconds = 60 * 500;
            break;

        case "5m":
            seconds = 300 * 500;
            break;

        case "15m":
            seconds = 900 * 500;
            break;

        case "30m":
            seconds = 1800 * 500;
            break;

        case "1h":
            seconds = 3600 * 500;
            break;

        default:
            seconds = 86400 * 500;
    }

    return {
        period1: now - seconds,
        period2: now
    };
}

// ------------------------------------------------------------
// YAHOO CANDLES
// ------------------------------------------------------------

async function getYahooCandles(info, timeframe) {

    const symbol = yahooSymbol(info);

    if (!symbol) {
        throw new Error("Yahoo symbol unavailable");
    }

    const interval =
        yahooInterval(timeframe);

    const period =
        yahooPeriod(timeframe);

    const url =
        `${YAHOO_API}/v8/finance/chart/` +
        `${encodeURIComponent(symbol)}` +
        `?period1=${period.period1}` +
        `&period2=${period.period2}` +
        `&interval=${interval}` +
        `&events=history` +
        `&includeAdjustedClose=true`;

    const response =
        await fetch(url, {
            headers: {
                "Accept": "application/json",
                "User-Agent": "Mozilla/5.0"
            }
        });

    if (!response.ok) {

        throw new Error(
            `Market data error: ${response.status}`
        );
    }

    const data =
        await response.json();

    const result =
        data?.chart?.result?.[0];

    if (!result) {

        throw new Error(
            "No market data returned"
        );
    }

    const timestamps =
        result.timestamp || [];

    const quote =
        result.indicators?.quote?.[0];

    if (!quote) {

        throw new Error(
            "No candle data returned"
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
        const volume = quote.volume?.[i] ?? 0;

        if (
            open == null ||
            high == null ||
            low == null ||
            close == null
        ) {
            continue;
        }

        candles.push({
            time: Number(timestamps[i]) * 1000,
            open: Number(open),
            high: Number(high),
            low: Number(low),
            close: Number(close),
            volume: Number(volume)
        });
    }

    return candles;
}

// ------------------------------------------------------------
// ATR
// ------------------------------------------------------------

function calculateATR(candles, period = 14) {

    if (candles.length < period + 1) {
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
                current.high - current.low,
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

    return (
        recent.reduce(
            (a, b) => a + b,
            0
        ) / recent.length
    );
}

// ------------------------------------------------------------
// SWING HIGH / LOW
// ------------------------------------------------------------

function isSwingHigh(candles, index, strength = 2) {

    if (
        index < strength ||
        index >= candles.length - strength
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
            candles[index - i].high >= price ||
            candles[index + i].high >= price
        ) {
            return false;
        }
    }

    return true;
}

function isSwingLow(candles, index, strength = 2) {

    if (
        index < strength ||
        index >= candles.length - strength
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
            candles[index - i].low <= price ||
            candles[index + i].low <= price
        ) {
            return false;
        }
    }

    return true;
}

// ------------------------------------------------------------
// MARKET STRUCTURE
// ------------------------------------------------------------

function detectMarketStructure(candles) {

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

    const lastHighs =
        highs.slice(-4);

    const lastLows =
        lows.slice(-4);

    let trend = "NEUTRAL";

    if (
        lastHighs.length >= 2 &&
        lastLows.length >= 2
    ) {

        const h1 =
            lastHighs[lastHighs.length - 2]
                .price;

        const h2 =
            lastHighs[lastHighs.length - 1]
                .price;

        const l1 =
            lastLows[lastLows.length - 2]
                .price;

        const l2 =
            lastLows[lastLows.length - 1]
                .price;

        if (
            h2 > h1 &&
            l2 > l1
        ) {
            trend = "BULLISH";
        }

        if (
            h2 < h1 &&
            l2 < l1
        ) {
            trend = "BEARISH";
        }
    }

    return {
        trend,
        highs: lastHighs,
        lows: lastLows
    };
}

// ------------------------------------------------------------
// LIQUIDITY SWEEP
// ------------------------------------------------------------

function detectLiquiditySweep(candles) {

    const n =
        candles.length;

    if (n < 10) {
        return {
            bullish: false,
            bearish: false
        };
    }

    const current =
        candles[n - 1];

    const previous =
        candles.slice(
            n - 7,
            n - 1
        );

    const recentHigh =
        Math.max(
            ...previous.map(
                c => c.high
            )
        );

    const recentLow =
        Math.min(
            ...previous.map(
                c => c.low
            )
        );

    const bullish =
        current.low < recentLow &&
        current.close > recentLow;

    const bearish =
        current.high > recentHigh &&
        current.close < recentHigh;

    return {
        bullish,
        bearish
    };
}

// ------------------------------------------------------------
// DISPLACEMENT
// ------------------------------------------------------------

function detectDisplacement(
    candles,
    atr
) {

    if (!atr) {
        return {
            bullish: false,
            bearish: false
        };
    }

    const c =
        candles[candles.length - 1];

    const body =
        Math.abs(
            c.close - c.open
        );

    const bullish =
        c.close > c.open &&
        body >= atr * 0.8;

    const bearish =
        c.close < c.open &&
        body >= atr * 0.8;

    return {
        bullish,
        bearish
    };
}

// ------------------------------------------------------------
// FVG
// ------------------------------------------------------------

function detectFVG(candles) {

    const n =
        candles.length;

    if (n < 3) {
        return {
            bullish: false,
            bearish: false
        };
    }

    const a =
        candles[n - 3];

    const b =
        candles[n - 2];

    const c =
        candles[n - 1];

    const bullish =
        c.low > a.high &&
        b.close > b.open;

    const bearish =
        c.high < a.low &&
        b.close < b.open;

    return {
        bullish,
        bearish
    };
}

// ------------------------------------------------------------
// ORDER BLOCK
// ------------------------------------------------------------

function detectOrderBlock(candles) {

    const n =
        candles.length;

    if (n < 5) {
        return {
            bullish: false,
            bearish: false
        };
    }

    const c1 =
        candles[n - 2];

    const c2 =
        candles[n - 1];

    const bullish =
        c1.close < c1.open &&
        c2.close > c2.open &&
        c2.close > c1.high;

    const bearish =
        c1.close > c1.open &&
        c2.close < c2.open &&
        c2.close < c1.low;

    return {
        bullish,
        bearish
    };
}

// ------------------------------------------------------------
// MSS / CHOCH
// ------------------------------------------------------------

function detectMSS(
    candles,
    structure
) {

    if (
        !structure.highs.length ||
        !structure.lows.length
    ) {
        return {
            bullish: false,
            bearish: false
        };
    }

    const current =
        candles[candles.length - 1];

    const lastHigh =
        structure.highs[
            structure.highs.length - 1
        ].price;

    const lastLow =
        structure.lows[
            structure.lows.length - 1
        ].price;

    return {
        bullish:
            current.close > lastHigh,

        bearish:
            current.close < lastLow
    };
}

// ------------------------------------------------------------
// BOS
// ------------------------------------------------------------

function detectBOS(
    candles,
    structure
) {

    const current =
        candles[candles.length - 1];

    const previousHigh =
        structure.highs.length
            ? structure.highs[
                structure.highs.length - 1
              ].price
            : null;

    const previousLow =
        structure.lows.length
            ? structure.lows[
                structure.lows.length - 1
              ].price
            : null;

    return {
        bullish:
            previousHigh !== null &&
            current.close > previousHigh,

        bearish:
            previousLow !== null &&
            current.close < previousLow
    };
}

// ------------------------------------------------------------
// HTF TREND
// ------------------------------------------------------------

async function getHTFTrend(
    info,
    timeframe,
    fallbackTrend
) {

    try {

        let htf;

        if (
            timeframe === "1m" ||
            timeframe === "5m"
        ) {
            htf = "1h";
        }
        else if (
            timeframe === "15m" ||
            timeframe === "30m"
        ) {
            htf = "4h";
        }
        else {
            htf = "1d";
        }

        let candles;

        if (info.type === "crypto") {

            candles =
                await getBinanceCandles(
                    info.symbol,
                    htf
                );

        } else {

            candles =
                await getYahooCandles(
                    info,
                    htf
                );
        }

        if (!candles.length) {
            return fallbackTrend;
        }

        return detectMarketStructure(
            candles
        ).trend;

    } catch (error) {

        return fallbackTrend;
    }
}

// ------------------------------------------------------------
// SUPPLY / DEMAND ZONES
// ------------------------------------------------------------

function detectZones(candles) {

    const demand = [];
    const supply = [];

    const recent =
        candles.slice(-80);

    for (
        let i = 2;
        i < recent.length - 2;
        i++
    ) {

        const c =
            recent[i];

        const next =
            recent[i + 1];

        const body =
            Math.abs(
                c.close - c.open
            );

        const range =
            c.high - c.low;

        if (
            range <= 0
        ) {
            continue;
        }

        // Demand
        if (
            c.close < c.open &&
            next.close > next.open &&
            next.close > c.high
        ) {

            demand.push({
                high: c.high,
                low: c.low,
                score: 1
            });
        }

        // Supply
        if (
            c.close > c.open &&
            next.close < next.open &&
            next.close < c.low
        ) {

            supply.push({
                high: c.high,
                low: c.low,
                score: 1
            });
        }
    }

    return {
        demand: demand.slice(-3),
        supply: supply.slice(-3)
    };
}

// ------------------------------------------------------------
// SCORE ENGINE
// ------------------------------------------------------------

function calculateSignal(
    candles,
    structure,
    liquidity,
    mss,
    bos,
    orderBlock,
    fvg,
    displacement,
    htfTrend
) {

    let bullishScore = 0;
    let bearishScore = 0;

    // Liquidity
    if (liquidity.bullish)
        bullishScore += 1;

    if (liquidity.bearish)
        bearishScore += 1;

    // MSS
    if (mss.bullish)
        bullishScore += 1;

    if (mss.bearish)
        bearishScore += 1;

    // BOS
    if (bos.bullish)
        bullishScore += 1;

    if (bos.bearish)
        bearishScore += 1;

    // Order Block
    if (orderBlock.bullish)
        bullishScore += 1;

    if (orderBlock.bearish)
        bearishScore += 1;

    // FVG
    if (fvg.bullish)
        bullishScore += 1;

    if (fvg.bearish)
        bearishScore += 1;

    // Displacement
    if (displacement.bullish)
        bullishScore += 1;

    if (displacement.bearish)
        bearishScore += 1;

    // HTF Trend
    if (htfTrend === "BULLISH")
        bullishScore += 1;

    if (htfTrend === "BEARISH")
        bearishScore += 1;

    let signal = "WAITING";
    let score = 0;

    if (
        bullishScore >= 5 &&
        bullishScore > bearishScore
    ) {

        signal = "BUY";
        score = bullishScore;

    } else if (
        bearishScore >= 5 &&
        bearishScore > bullishScore
    ) {

        signal = "SELL";
        score = bearishScore;

    } else {

        score =
            Math.max(
                bullishScore,
                bearishScore
            );
    }

    return {
        signal,
        score,
        bullishScore,
        bearishScore
    };
}

// ------------------------------------------------------------
// TRADE LEVELS
// ------------------------------------------------------------

function calculateTradeLevels(
    candles,
    signal,
    atr
) {

    const current =
        candles[candles.length - 1];

    const price =
        current.close;

    if (
        signal !== "BUY" &&
        signal !== "SELL"
    ) {

        return {
            entry: price,
            stopLoss: null,
            takeProfit: null,
            rr: "1:3"
        };
    }

    const risk =
        Math.max(
            atr * 1.2,
            price * 0.001
        );

    let stopLoss;
    let takeProfit;

    if (signal === "BUY") {

        stopLoss =
            price - risk;

        takeProfit =
            price + risk * 3;

    } else {

        stopLoss =
            price + risk;

        takeProfit =
            price - risk * 3;
    }

    return {
        entry: price,
        stopLoss,
        takeProfit,
        rr: "1:3"
    };
}

// ------------------------------------------------------------
// MAIN ANALYSIS
// ------------------------------------------------------------

async function analyze(
    symbol,
    timeframe
) {

    const info =
        getSymbolInfo(symbol);

    const tf =
        normalizeTimeframe(timeframe);

    let candles;

    // ------------------------------------------
    // MARKET DATA
    // ------------------------------------------

    if (info.type === "crypto") {

        candles =
            await getBinanceCandles(
                info.symbol,
                tf
            );

    } else {

        candles =
            await getYahooCandles(
                info,
                tf
            );
    }

    if (
        !candles ||
        candles.length < 30
    ) {

        throw new Error(
            "Not enough candle data"
        );
    }

    // ------------------------------------------
    // ANALYSIS
    // ------------------------------------------

    const structure =
        detectMarketStructure(
            candles
        );

    const liquidity =
        detectLiquiditySweep(
            candles
        );

    const atr =
        calculateATR(
            candles
        );

    const displacement =
        detectDisplacement(
            candles,
            atr
        );

    const fvg =
        detectFVG(
            candles
        );

    const orderBlock =
        detectOrderBlock(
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

    const htfTrend =
        await getHTFTrend(
            info,
            tf,
            structure.trend
        );

    const result =
        calculateSignal(
            candles,
            structure,
            liquidity,
            mss,
            bos,
            orderBlock,
            fvg,
            displacement,
            htfTrend
        );

    const trade =
        calculateTradeLevels(
            candles,
            result.signal,
            atr
        );

    const zones =
        detectZones(
            candles
        );

    const current =
        candles[candles.length - 1];

    // ------------------------------------------
    // FINAL RESPONSE
    // ------------------------------------------

    return {

        success: true,

        engine: "OWAJID-SMC-ENGINE",

        timestamp:
            new Date().toISOString(),

        market: {
            symbol,
            type: info.type,
            exchange: info.exchange,
            normalizedSymbol: info.symbol,
            timeframe: tf
        },

        price: current.close,

        signal: result.signal,

        score: result.score,

        maxScore: 9,

        bullishScore:
            result.bullishScore,

        bearishScore:
            result.bearishScore,

        rr: trade.rr,

        trade: {
            entry: trade.entry,
            stopLoss: trade.stopLoss,
            takeProfit: trade.takeProfit
        },

        structure: {
            trend: structure.trend,
            mss: {
                bullish: mss.bullish,
                bearish: mss.bearish
            },
            bos: {
                bullish: bos.bullish,
                bearish: bos.bearish
            }
        },

        confirmations: {

            liquiditySweep: {
                bullish:
                    liquidity.bullish,
                bearish:
                    liquidity.bearish
            },

            orderBlock: {
                bullish:
                    orderBlock.bullish,
                bearish:
                    orderBlock.bearish
            },

            fvg: {
                bullish:
                    fvg.bullish,
                bearish:
                    fvg.bearish
            },

            displacement: {
                bullish:
                    displacement.bullish,
                bearish:
                    displacement.bearish
            },

            htfTrend
        },

        zones,

        candlesAnalyzed:
            candles.length
    };
}

// ------------------------------------------------------------
// REQUEST HANDLER
// ------------------------------------------------------------

export default {

    async fetch(request) {

        if (
            request.method === "OPTIONS"
        ) {
            return handleOptions();
        }

        const url =
            new URL(request.url);

        // ----------------------------------------------------
        // HEALTH CHECK
        // ----------------------------------------------------

        if (
            url.pathname === "/" ||
            url.pathname === "/api" ||
            url.pathname === "/api/health"
        ) {

            return json({
                success: true,
                status: "ONLINE",
                engine: "OWAJID-SMC-ENGINE",
                message:
                    "Analysis engine is running.",
                timestamp:
                    new Date().toISOString()
            });
        }

        // ----------------------------------------------------
        // ANALYSIS ENDPOINT
        // ----------------------------------------------------

        if (
            url.pathname === "/api/analyze"
        ) {

            try {

                let symbol =
                    url.searchParams.get(
                        "symbol"
                    );

                let timeframe =
                    url.searchParams.get(
                        "timeframe"
                    );

                // --------------------------------------------
                // POST SUPPORT
                // --------------------------------------------

                if (
                    request.method === "POST"
                ) {

                    try {

                        const body =
                            await request.json();

                        symbol =
                            body.symbol ||
                            symbol;

                        timeframe =
                            body.timeframe ||
                            timeframe;

                    } catch (error) {
                        // Ignore invalid/empty POST body
                    }
                }

                symbol =
                    cleanSymbol(
                        symbol ||
                        "BINANCE:BTCUSDT"
                    );

                timeframe =
                    normalizeTimeframe(
                        timeframe ||
                        "15m"
                    );

                const result =
                    await analyze(
                        symbol,
                        timeframe
                    );

                return json(
                    result
                );

            } catch (error) {

                return json({

                    success: false,

                    engine:
                        "OWAJID-SMC-ENGINE",

                    error:
                        error?.message ||
                        "Analysis failed",

                    message:
                        "Market data or analysis engine error.",

                    timestamp:
                        new Date().toISOString()

                }, 500);
            }
        }

        // ----------------------------------------------------
        // 404
        // ----------------------------------------------------

        return json({

            success: false,

            error: "Endpoint not found",

            availableEndpoints: [
                "/api/health",
                "/api/analyze?symbol=BINANCE:BTCUSDT&timeframe=15m"
            ]

        }, 404);
    }
};
