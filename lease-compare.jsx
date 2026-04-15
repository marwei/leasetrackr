// When loaded as ES module, use imports. When loaded via script tag, use globals.
const _React = typeof React !== 'undefined' ? React : await import('react');
const { useState, useMemo, useCallback, useReducer, useEffect } = _React;

const _Recharts = typeof Recharts !== 'undefined' ? Recharts : await import('recharts');
const { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar, Cell, Legend } = _Recharts;

const _Lucide = typeof lucideReact !== 'undefined' ? lucideReact : await import('lucide-react');
const { ArrowLeft, Car, Zap, Fuel, Filter, ChevronDown, ChevronUp, TrendingDown, TrendingUp, DollarSign, Wrench, Search, X, BarChart3, Info, Loader } = _Lucide;

const _ = typeof window !== 'undefined' && window._ ? window._ : (await import('lodash')).default;

// ============================================================
// CONSTANTS
// ============================================================

const TAX_RATE = 0.1075;
const ELEC_RATE = 0.28;
const GAS_RATE = 5.90;
const MONTHLY_MILES = 625; // 7500/yr
const SNAPSHOT_DATE = "2026-04-14";

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function calcEffective(deal) {
  const withTax = deal.payment * (1 + TAX_RATE);
  const amortized = (deal.das + deal.fee) / deal.term;
  return Math.round(withTax + amortized);
}

function calcFuelMonthly(vehicle) {
  if (vehicle.type === "EV") {
    return Math.round((MONTHLY_MILES / vehicle.miPerKwh) * ELEC_RATE);
  } else if (vehicle.type === "PHEV") {
    const evCost = (MONTHLY_MILES * 0.4 / 3.0) * ELEC_RATE;
    const gasCost = (MONTHLY_MILES * 0.6 / vehicle.mpg) * GAS_RATE;
    return Math.round(evCost + gasCost);
  } else {
    return Math.round((MONTHLY_MILES / vehicle.mpg) * GAS_RATE);
  }
}

function calcMaintMonthly(vehicle, term) {
  const base = vehicle.type === "EV" ? 10 : vehicle.type === "PHEV" ? 15 : 18;
  if (vehicle.maintMonths >= term) return 0;
  if (vehicle.maintMonths > 0) {
    return Math.round((base * (term - vehicle.maintMonths)) / term);
  }
  return base;
}

function calcTCO(deal, vehicle) {
  const eff = calcEffective(deal);
  const fuel = calcFuelMonthly(vehicle);
  const maint = calcMaintMonthly(vehicle, deal.term);
  return eff + fuel + maint;
}

function getPrice(deal, vehicle, metric) {
  if (metric === "sticker") return deal.payment;
  if (metric === "effective") return calcEffective(deal);
  return calcTCO(deal, vehicle);
}

function getDateDiffDays(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const now = new Date();
  const ms = now - date;
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

function getDataFreshnessColor(days) {
  if (days === 0) return "bg-green-500";
  if (days === 1) return "bg-yellow-500";
  return "bg-red-500";
}

// ============================================================
// STATE MANAGEMENT
// ============================================================

const initialState = {
  view: "grid", // "grid" | "detail"
  selectedVehicleId: null,
  metric: "tco", // "sticker" | "effective" | "tco"
  filterTypes: [],
  filterClasses: [],
  sortBy: "price", // "price" | "name" | "msrp"
  sortDir: "asc",
  search: "",
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_METRIC": return { ...state, metric: action.value };
    case "TOGGLE_TYPE": {
      const types = state.filterTypes.includes(action.value)
        ? state.filterTypes.filter(t => t !== action.value)
        : [...state.filterTypes, action.value];
      return { ...state, filterTypes: types };
    }
    case "TOGGLE_CLASS": {
      const cls = state.filterClasses.includes(action.value)
        ? state.filterClasses.filter(c => c !== action.value)
        : [...state.filterClasses, action.value];
      return { ...state, filterClasses: cls };
    }
    case "SET_SORT": return { ...state, sortBy: action.value, sortDir: state.sortBy === action.value && state.sortDir === "asc" ? "desc" : "asc" };
    case "SET_SEARCH": return { ...state, search: action.value };
    case "SELECT_VEHICLE": return { ...state, view: "detail", selectedVehicleId: action.value };
    case "GO_BACK": return { ...state, view: "grid", selectedVehicleId: null };
    case "INIT_FILTERS": return {
      ...state,
      filterTypes: action.types,
      filterClasses: action.classes
    };
    default: return state;
  }
}

// ============================================================
// DATA LOADING HOOK
// ============================================================

function useDataLoader() {
  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState([]);
  const [deals, setDeals] = useState([]);
  const [historyData, setHistoryData] = useState({});
  const [dataSource, setDataSource] = useState("embedded");
  const [snapshotDate, setSnapshotDate] = useState(SNAPSHOT_DATE);

  useEffect(() => {
    async function loadData() {
      try {
        // Try to fetch from JSON files
        const [dealsRes, vehiclesRes, historyRes] = await Promise.all([
          fetch("/data/deals-latest.json"),
          fetch("/data/vehicles.json"),
          fetch("/data/history.json"),
        ]);

        if (!dealsRes.ok || !vehiclesRes.ok || !historyRes.ok) {
          throw new Error("Fetch failed");
        }

        const dealsData = await dealsRes.json();
        const vehiclesData = await vehiclesRes.json();
        const histData = await historyRes.json();

        setVehicles(vehiclesData);
        setDeals(dealsData);
        setHistoryData(histData);
        setDataSource("live");

        // Extract snapshot date from response header or use default
        const dateHeader = dealsRes.headers.get("x-snapshot-date");
        if (dateHeader) setSnapshotDate(dateHeader);
      } catch (err) {
        // Fallback to embedded data
        setVehicles(FALLBACK_VEHICLES);
        setDeals(FALLBACK_DEALS);
        setHistoryData(FALLBACK_HISTORY);
        setDataSource("embedded");
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  return { loading, vehicles, deals, historyData, dataSource, snapshotDate };
}

// ============================================================
// COMPONENTS
// ============================================================

function TypeBadge({ type }) {
  const bg = { EV: "bg-green-100 text-green-800", PHEV: "bg-blue-100 text-blue-800", Hybrid: "bg-yellow-100 text-yellow-800", Gas: "bg-red-100 text-red-800" };
  const icons = { EV: "⚡", PHEV: "🔌", Hybrid: "🔋", Gas: "⛽" };
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${bg[type]}`}>{icons[type]} {type}</span>;
}

function MetricToggle({ metric, dispatch }) {
  const opts = [
    { key: "sticker", label: "Sticker Price", desc: "Quoted monthly" },
    { key: "effective", label: "Effective Monthly", desc: "With tax + DAS" },
    { key: "tco", label: "True Cost", desc: "Lease + Fuel + Maint" },
  ];
  return (
    <div className="flex rounded-lg overflow-hidden border border-gray-300 bg-white">
      {opts.map(o => (
        <button key={o.key} onClick={() => dispatch({ type: "SET_METRIC", value: o.key })}
          className={`px-4 py-2 text-sm font-medium transition-colors ${metric === o.key ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-100"}`}>
          <div>{o.label}</div>
          <div className={`text-xs ${metric === o.key ? "text-blue-100" : "text-gray-400"}`}>{o.desc}</div>
        </button>
      ))}
    </div>
  );
}

function FilterBar({ state, dispatch, allTypes, allClasses }) {
  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <div className="flex items-center gap-1">
        <Filter size={14} className="text-gray-500" />
        <span className="text-xs font-semibold text-gray-500 uppercase">Type:</span>
        {allTypes.map(t => (
          <button key={t} onClick={() => dispatch({ type: "TOGGLE_TYPE", value: t })}
            className={`px-2 py-1 text-xs rounded font-medium border transition-colors ${
              state.filterTypes.includes(t) ? "border-blue-400 bg-blue-50 text-blue-700" : "border-gray-200 bg-gray-50 text-gray-400"}`}>
            {t}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs font-semibold text-gray-500 uppercase">Class:</span>
        {allClasses.map(c => (
          <button key={c} onClick={() => dispatch({ type: "TOGGLE_CLASS", value: c })}
            className={`px-2 py-1 text-xs rounded font-medium border transition-colors ${
              state.filterClasses.includes(c) ? "border-blue-400 bg-blue-50 text-blue-700" : "border-gray-200 bg-gray-50 text-gray-400"}`}>
            {c}
          </button>
        ))}
      </div>
      <div className="relative ml-auto">
        <Search size={14} className="absolute left-2 top-2.5 text-gray-400" />
        <input type="text" placeholder="Search vehicles..." value={state.search}
          onChange={e => dispatch({ type: "SET_SEARCH", value: e.target.value })}
          className="pl-7 pr-8 py-2 text-sm border border-gray-300 rounded-lg w-48 focus:outline-none focus:ring-2 focus:ring-blue-400" />
        {state.search && <button onClick={() => dispatch({ type: "SET_SEARCH", value: "" })} className="absolute right-2 top-2.5 text-gray-400 hover:text-gray-600"><X size={14} /></button>}
      </div>
    </div>
  );
}

function SortButton({ label, field, state, dispatch }) {
  const active = state.sortBy === field;
  return (
    <button onClick={() => dispatch({ type: "SET_SORT", value: field })}
      className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded ${active ? "bg-blue-100 text-blue-700" : "text-gray-500 hover:bg-gray-100"}`}>
      {label}
      {active && (state.sortDir === "asc" ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
    </button>
  );
}

function VehicleCard({ vehicle, bestDeal, bestPrice, allDeals, metric, onClick }) {
  const fuel = calcFuelMonthly(vehicle);
  const gasBaseline = Math.round((MONTHLY_MILES / 24) * GAS_RATE);
  const fuelSavings = gasBaseline - fuel;
  const dealCount = allDeals.length;

  return (
    <div onClick={onClick} className="bg-white rounded-xl border border-gray-200 p-4 cursor-pointer hover:shadow-lg hover:border-blue-300 transition-all group">
      <div className="flex justify-between items-start mb-2">
        <div>
          <h3 className="font-bold text-gray-900 group-hover:text-blue-600 transition-colors">{vehicle.name}</h3>
          <div className="flex items-center gap-2 mt-1">
            <TypeBadge type={vehicle.type} />
            <span className="text-xs text-gray-400">{vehicle.class}</span>
          </div>
        </div>
        <div className="text-right">
          <div className={`text-2xl font-bold ${vehicle.type === "EV" ? "text-green-700" : "text-gray-900"}`}>
            ${bestPrice}<span className="text-sm font-normal text-gray-400">/mo</span>
          </div>
          <div className="text-xs text-gray-400">
            {metric === "tco" ? "true cost" : metric === "effective" ? "effective" : "quoted"}
          </div>
        </div>
      </div>

      {metric === "tco" && (
        <div className="flex gap-3 mt-3 pt-3 border-t border-gray-100 text-xs">
          <div className="flex-1">
            <div className="text-gray-400">Lease</div>
            <div className="font-semibold">${calcEffective(bestDeal)}</div>
          </div>
          <div className="flex-1">
            <div className="text-gray-400">Fuel</div>
            <div className={`font-semibold ${fuel < 80 ? "text-green-600" : ""}`}>${fuel}</div>
          </div>
          <div className="flex-1">
            <div className="text-gray-400">Maint</div>
            <div className={`font-semibold ${calcMaintMonthly(vehicle, bestDeal.term) === 0 ? "text-green-600" : ""}`}>
              ${calcMaintMonthly(vehicle, bestDeal.term)}
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between items-center mt-3 pt-2 border-t border-gray-100">
        <div className="flex items-center gap-3 text-xs text-gray-400">
          <span>{bestDeal.broker}</span>
          <span>{bestDeal.term}mo</span>
        </div>
        <div className="flex items-center gap-1">
          {fuelSavings > 40 && <span className="text-xs text-green-600 font-medium">saves ${fuelSavings}/mo fuel</span>}
          {dealCount > 1 && <span className="text-xs bg-gray-100 px-1.5 py-0.5 rounded text-gray-500">{dealCount} deals</span>}
        </div>
      </div>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center">
      <div className="text-center">
        <Loader size={48} className="mx-auto mb-4 text-blue-600 animate-spin" />
        <p className="text-gray-600 font-medium">Loading lease data...</p>
      </div>
    </div>
  );
}

function GridView({ state, dispatch, vehicleMap, enrichedDeals, allTypes, allClasses }) {
  const metric = state.metric;
  const vehicleDeals = useMemo(() => {
    const grouped = _.groupBy(enrichedDeals, "vehicleId");
    return Object.entries(grouped).map(([vid, deals]) => {
      const vehicle = vehicleMap[vid];
      const sorted = _.sortBy(deals, d => getPrice(d, vehicle, metric));
      return { vehicle, deals: sorted, bestDeal: sorted[0], bestPrice: getPrice(sorted[0], vehicle, metric) };
    });
  }, [metric, enrichedDeals, vehicleMap]);

  const filtered = useMemo(() => {
    return vehicleDeals.filter(vd => {
      if (!state.filterTypes.includes(vd.vehicle.type)) return false;
      if (!state.filterClasses.includes(vd.vehicle.class)) return false;
      if (state.search) {
        const s = state.search.toLowerCase();
        if (!vd.vehicle.name.toLowerCase().includes(s) && !vd.vehicle.make.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [vehicleDeals, state.filterTypes, state.filterClasses, state.search]);

  const sorted = useMemo(() => {
    const dir = state.sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (state.sortBy === "price") return (a.bestPrice - b.bestPrice) * dir;
      if (state.sortBy === "name") return a.vehicle.name.localeCompare(b.vehicle.name) * dir;
      if (state.sortBy === "msrp") return (a.vehicle.msrp - b.vehicle.msrp) * dir;
      return 0;
    });
  }, [filtered, state.sortBy, state.sortDir]);

  const evCount = sorted.filter(v => v.vehicle.type === "EV").length;
  const gasCount = sorted.filter(v => ["Gas", "Hybrid", "PHEV"].includes(v.vehicle.type)).length;

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <MetricToggle metric={metric} dispatch={dispatch} />
        <div className="text-sm text-gray-500">
          {sorted.length} vehicles ({evCount} EV, {gasCount} gas/hybrid) &bull; {enrichedDeals.length} deals
        </div>
      </div>
      <FilterBar state={state} dispatch={dispatch} allTypes={allTypes} allClasses={allClasses} />
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs text-gray-500">Sort:</span>
        <SortButton label="Price" field="price" state={state} dispatch={dispatch} />
        <SortButton label="Name" field="name" state={state} dispatch={dispatch} />
        <SortButton label="MSRP" field="msrp" state={state} dispatch={dispatch} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sorted.map(vd => (
          <VehicleCard key={vd.vehicle.id} vehicle={vd.vehicle} bestDeal={vd.bestDeal}
            bestPrice={vd.bestPrice} allDeals={vd.deals} metric={metric}
            onClick={() => dispatch({ type: "SELECT_VEHICLE", value: vd.vehicle.id })} />
        ))}
      </div>
      {sorted.length === 0 && <div className="text-center py-12 text-gray-400">No vehicles match your filters</div>}
    </div>
  );
}

function DetailView({ vehicleId, metric, dispatch, vehicleMap, enrichedDeals, historyData }) {
  const vehicle = vehicleMap[vehicleId];
  const deals = useMemo(() =>
    enrichedDeals.filter(d => d.vehicleId === vehicleId).sort((a, b) => getPrice(a, vehicle, metric) - getPrice(b, vehicle, metric)),
    [vehicleId, metric, enrichedDeals, vehicle]
  );

  const history = useMemo(() => {
    // Try to get real history from loaded data
    if (historyData?.vehicles?.[vehicleId]?.history) {
      const rawHistory = historyData.vehicles[vehicleId].history;
      // Map to the selected metric
      return rawHistory.map(h => {
        let price = h.sticker;
        if (metric === "effective") price = h.effective;
        else if (metric === "tco") price = h.tco;
        return {
          date: h.date,
          displayDate: new Date(h.date).toLocaleDateString("en-US", { month: "numeric", day: "numeric" }),
          price,
        };
      });
    }
    // Fallback: generate synthetic history
    const basePrice = getPrice(deals[0], vehicle, metric);
    const data = [];
    const now = new Date(SNAPSHOT_DATE);
    let price = basePrice * 1.08;
    for (let i = 60; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const noise = (Math.random() - 0.5) * basePrice * 0.04;
      const trend = -((60 - i) / 60) * basePrice * 0.06;
      price = basePrice * 1.06 + trend + noise;
      data.push({
        date: `${d.getMonth() + 1}/${d.getDate()}`,
        displayDate: `${d.getMonth() + 1}/${d.getDate()}`,
        price: Math.round(price),
      });
    }
    return data;
  }, [vehicleId, metric, deals, vehicle, historyData]);

  // Similar vehicles: same class, sorted by best price
  const similar = useMemo(() => {
    const grouped = _.groupBy(enrichedDeals, "vehicleId");
    const vDeals = Object.entries(grouped).map(([vid, d]) => {
      const v = vehicleMap[vid];
      const sorted = _.sortBy(d, doc => getPrice(doc, v, metric));
      return { vehicle: v, deals: sorted, bestDeal: sorted[0], bestPrice: getPrice(sorted[0], v, metric) };
    });
    return vDeals
      .filter(vd => vd.vehicle.class === vehicle.class && vd.vehicle.id !== vehicleId)
      .sort((a, b) => a.bestPrice - b.bestPrice)
      .slice(0, 6);
  }, [vehicleId, metric, enrichedDeals, vehicle, vehicleMap]);

  const fuel = calcFuelMonthly(vehicle);
  const gasBaseline = Math.round((MONTHLY_MILES / 24) * GAS_RATE);
  const fuelSavings = gasBaseline - fuel;
  const bestPrice = getPrice(deals[0], vehicle, metric);

  return (
    <div>
      <button onClick={() => dispatch({ type: "GO_BACK" })}
        className="flex items-center gap-1 text-blue-600 hover:text-blue-800 mb-4 text-sm font-medium">
        <ArrowLeft size={16} /> Back to all vehicles
      </button>

      {/* Header */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-4">
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 mb-1">{vehicle.name}</h1>
            <div className="flex items-center gap-2 mb-3">
              <TypeBadge type={vehicle.type} />
              <span className="text-sm text-gray-600">{vehicle.class} Class</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-gray-500">MSRP</div>
                <div className="font-semibold text-gray-900">${vehicle.msrp.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-gray-500">HP</div>
                <div className="font-semibold text-gray-900">{vehicle.hp}</div>
              </div>
              <div>
                <div className="text-gray-500">Seats</div>
                <div className="font-semibold text-gray-900">{vehicle.seats}</div>
              </div>
              <div>
                <div className="text-gray-500">Cargo</div>
                <div className="font-semibold text-gray-900">{vehicle.cargo} cu ft</div>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className={`text-4xl font-bold mb-1 ${vehicle.type === "EV" ? "text-green-700" : "text-gray-900"}`}>
              ${bestPrice}
            </div>
            <div className="text-sm text-gray-500 mb-3">
              {metric === "tco" ? "true cost/mo" : metric === "effective" ? "effective/mo" : "sticker/mo"}
            </div>
            {metric === "tco" && (
              <div className="flex gap-3 text-xs">
                <div>
                  <div className="text-gray-400">Lease</div>
                  <div className="font-semibold">${calcEffective(deals[0])}</div>
                </div>
                <div>
                  <div className="text-gray-400">Fuel</div>
                  <div className={`font-semibold ${fuel < 80 ? "text-green-600" : ""}`}>${fuel}</div>
                </div>
                <div>
                  <div className="text-gray-400">Maint</div>
                  <div className={`font-semibold ${calcMaintMonthly(vehicle, deals[0].term) === 0 ? "text-green-600" : ""}`}>
                    ${calcMaintMonthly(vehicle, deals[0].term)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Price history chart */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-4">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Price History (60 days)</h2>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={history}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="displayDate" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={(v) => `$${v}`} />
            <Line type="monotone" dataKey="price" stroke="#3b82f6" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Deals table */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-4">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Available Deals</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200">
              <tr className="text-left text-xs font-semibold text-gray-500 uppercase">
                <th className="pb-2">Broker</th>
                <th className="pb-2">Payment</th>
                <th className="pb-2">Effective</th>
                <th className="pb-2">Term</th>
                <th className="pb-2">Miles</th>
                <th className="pb-2">DAS</th>
                <th className="pb-2">Fee</th>
                <th className="pb-2">Requirements</th>
              </tr>
            </thead>
            <tbody>
              {deals.map((d, i) => (
                <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-2 font-medium text-gray-900">{d.broker}</td>
                  <td className="py-2 text-gray-700">${d.payment}</td>
                  <td className="py-2 text-gray-700">${d.effective}</td>
                  <td className="py-2 text-gray-700">{d.term}mo</td>
                  <td className="py-2 text-gray-700">{d.miles.toLocaleString()}</td>
                  <td className="py-2 text-gray-700">${d.das.toLocaleString()}</td>
                  <td className="py-2 text-gray-700">${d.fee}</td>
                  <td className="py-2 text-gray-600">{d.req === "None" ? "—" : d.req}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Similar vehicles */}
      {similar.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-4">
          <h2 className="text-lg font-bold text-gray-900 mb-4">Similar {vehicle.class} Vehicles</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {similar.map(s => (
              <VehicleCard key={s.vehicle.id} vehicle={s.vehicle} bestDeal={s.bestDeal}
                bestPrice={s.bestPrice} allDeals={s.deals} metric={metric}
                onClick={() => dispatch({ type: "SELECT_VEHICLE", value: s.vehicle.id })} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// MAIN APP COMPONENT
// ============================================================

// Export for ES modules, also set as global for script-tag loading
function App() {
  const { loading, vehicles, deals, historyData, dataSource, snapshotDate } = useDataLoader();
  const [state, dispatch] = useReducer(reducer, initialState);

  // Initialize filters when data loads
  useEffect(() => {
    if (vehicles.length > 0 && state.filterTypes.length === 0) {
      const allTypes = [...new Set(vehicles.map(v => v.type))].sort();
      const allClasses = [...new Set(vehicles.map(v => v.class))].sort();
      dispatch({ type: "INIT_FILTERS", types: allTypes, classes: allClasses });
    }
  }, [vehicles, state.filterTypes.length]);

  if (loading) {
    return <LoadingSkeleton />;
  }

  // Build maps and enrich data
  const vehicleMap = {};
  vehicles.forEach(v => { vehicleMap[v.id] = v; });

  const enrichedDeals = deals.map((d, i) => ({
    ...d,
    _id: i,
    vehicle: vehicleMap[d.vehicleId],
    effective: calcEffective(d),
    fuel: calcFuelMonthly(vehicleMap[d.vehicleId]),
    maint: calcMaintMonthly(vehicleMap[d.vehicleId], d.term),
    tco: calcTCO(d, vehicleMap[d.vehicleId]),
  }));

  const allTypes = [...new Set(vehicles.map(v => v.type))].sort();
  const allClasses = [...new Set(vehicles.map(v => v.class))].sort();
  const daysDiff = getDateDiffDays(snapshotDate);
  const freshColor = getDataFreshnessColor(daysDiff);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Car size={28} className="text-blue-600" />
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Lease Compare</h1>
                <p className="text-xs text-gray-500">California Lease Marketplace Analysis</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-700 font-medium">
                Last updated: {new Date(snapshotDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
              </div>
              <div className="flex items-center gap-2 justify-end mt-1">
                <div className={`w-2 h-2 rounded-full ${freshColor}`}></div>
                <span className="text-xs text-gray-500">
                  {daysDiff === 0 ? "Today" : daysDiff === 1 ? "Yesterday" : `${daysDiff} days old`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-6 flex-1">
        {state.view === "grid"
          ? <GridView state={state} dispatch={dispatch} vehicleMap={vehicleMap} enrichedDeals={enrichedDeals} allTypes={allTypes} allClasses={allClasses} />
          : <DetailView vehicleId={state.selectedVehicleId} metric={state.metric} dispatch={dispatch} vehicleMap={vehicleMap} enrichedDeals={enrichedDeals} historyData={historyData} />
        }
      </div>

      {/* Footer */}
      <div className="border-t border-gray-200 bg-white px-6 py-4">
        <div className="flex flex-wrap justify-between items-center text-xs text-gray-400 gap-4">
          <div>
            Data from Leasehackr California Marketplace &bull; Effective = (payment &times; 1.1075) + (DAS + fee) &div; term &bull;
            True Cost = Effective + Fuel + Maintenance &bull; PG&E EV2-A off-peak rate &bull; Updated daily
          </div>
          <div>
            <span className="inline-flex items-center gap-1 px-2 py-1 bg-gray-100 rounded">
              {dataSource === "live" ? "Live (fetched)" : "Embedded (offline)"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// FALLBACK EMBEDDED DATA
// ============================================================

const FALLBACK_VEHICLES = [
  { id: "kona-se", name: "Hyundai Kona SE", make: "Hyundai", type: "Gas", class: "Subcompact", msrp: 24650, mpg: 33, miPerKwh: null, hp: 147, seats: 5, cargo: 27.7, length: 171.8, maintProgram: "None", maintMonths: 0 },
  { id: "kona-sel", name: "Hyundai Kona SEL Sport", make: "Hyundai", type: "Gas", class: "Subcompact", msrp: 27550, mpg: 33, miPerKwh: null, hp: 147, seats: 5, cargo: 27.7, length: 171.8, maintProgram: "None", maintMonths: 0 },
  { id: "tucson-se", name: "Hyundai Tucson SE", make: "Hyundai", type: "Gas", class: "Compact", msrp: 31550, mpg: 29, miPerKwh: null, hp: 187, seats: 5, cargo: 38.7, length: 182.3, maintProgram: "None", maintMonths: 0 },
  { id: "tucson-sel", name: "Hyundai Tucson SEL", make: "Hyundai", type: "Gas", class: "Compact", msrp: 33550, mpg: 29, miPerKwh: null, hp: 187, seats: 5, cargo: 38.7, length: 182.3, maintProgram: "None", maintMonths: 0 },
  { id: "tucson-hybrid", name: "Hyundai Tucson Hybrid Blue SE", make: "Hyundai", type: "Hybrid", class: "Compact", msrp: 34850, mpg: 38, miPerKwh: null, hp: 231, seats: 5, cargo: 38.7, length: 182.3, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-se-rwd", name: "Hyundai Ioniq 5 SE RWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 43800, mpg: null, miPerKwh: 3.5, hp: 225, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-sel-rwd", name: "Hyundai Ioniq 5 SEL RWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 47900, mpg: null, miPerKwh: 3.5, hp: 225, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-se", name: "Hyundai Ioniq 5 SE AWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 46800, mpg: null, miPerKwh: 3.3, hp: 320, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-sel", name: "Hyundai Ioniq 5 SEL AWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 50400, mpg: null, miPerKwh: 3.3, hp: 320, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-ltd-rwd", name: "Hyundai Ioniq 5 Limited RWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 52600, mpg: null, miPerKwh: 3.5, hp: 225, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq5-ltd", name: "Hyundai Ioniq 5 Limited AWD", make: "Hyundai", type: "EV", class: "Compact", msrp: 55400, mpg: null, miPerKwh: 3.3, hp: 320, seats: 5, cargo: 27.2, length: 182.7, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq9-se", name: "Hyundai Ioniq 9 SE AWD", make: "Hyundai", type: "EV", class: "3-Row", msrp: 56400, mpg: null, miPerKwh: 2.8, hp: 218, seats: 7, cargo: 55.0, length: 198.8, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq9-sel", name: "Hyundai Ioniq 9 SEL AWD", make: "Hyundai", type: "EV", class: "3-Row", msrp: 62150, mpg: null, miPerKwh: 2.8, hp: 218, seats: 7, cargo: 55.0, length: 198.8, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq9-ltd", name: "Hyundai Ioniq 9 Limited AWD", make: "Hyundai", type: "EV", class: "3-Row", msrp: 68400, mpg: null, miPerKwh: 2.8, hp: 218, seats: 7, cargo: 55.0, length: 198.8, maintProgram: "None", maintMonths: 0 },
  { id: "ioniq9-call", name: "Hyundai Ioniq 9 Calligraphy AWD", make: "Hyundai", type: "EV", class: "3-Row", msrp: 74400, mpg: null, miPerKwh: 2.8, hp: 218, seats: 7, cargo: 55.0, length: 198.8, maintProgram: "None", maintMonths: 0 },
  { id: "trailblazer", name: "Chevy TrailBlazer LS", make: "Chevrolet", type: "Gas", class: "Subcompact", msrp: 24995, mpg: 31, miPerKwh: null, hp: 137, seats: 5, cargo: 25.3, length: 174.4, maintProgram: "None", maintMonths: 0 },
  { id: "crosstrek", name: "Subaru Crosstrek AWD", make: "Subaru", type: "Gas", class: "Subcompact", msrp: 30290, mpg: 30, miPerKwh: null, hp: 152, seats: 5, cargo: 20.8, length: 176.4, maintProgram: "None", maintMonths: 0 },
  { id: "forester-base", name: "Subaru Forester Base", make: "Subaru", type: "Gas", class: "Compact", msrp: 36295, mpg: 29, miPerKwh: null, hp: 180, seats: 5, cargo: 28.9, length: 183.7, maintProgram: "None", maintMonths: 0 },
  { id: "forester-prem", name: "Subaru Forester Premium", make: "Subaru", type: "Gas", class: "Compact", msrp: 38295, mpg: 29, miPerKwh: null, hp: 180, seats: 5, cargo: 28.9, length: 183.7, maintProgram: "None", maintMonths: 0 },
  { id: "solterra", name: "Subaru Solterra EV", make: "Subaru", type: "EV", class: "Compact", msrp: 44995, mpg: null, miPerKwh: 3.2, hp: 215, seats: 5, cargo: 30.0, length: 184.6, maintProgram: "None", maintMonths: 0 },
  { id: "gla250", name: "Mercedes GLA 250", make: "Mercedes-Benz", type: "Gas", class: "Subcompact", msrp: 41050, mpg: 33, miPerKwh: null, hp: 221, seats: 5, cargo: 15.4, length: 174.4, maintProgram: "MB Prepaid", maintMonths: 12 },
  { id: "glb250", name: "Mercedes GLB 250", make: "Mercedes-Benz", type: "Gas", class: "Compact", msrp: 43850, mpg: 30, miPerKwh: null, hp: 221, seats: 5, cargo: 24.0, length: 182.3, maintProgram: "MB Prepaid", maintMonths: 12 },
  { id: "glc300", name: "Mercedes GLC 300", make: "Mercedes-Benz", type: "Gas", class: "Compact", msrp: 50200, mpg: 28, miPerKwh: null, hp: 258, seats: 5, cargo: 19.4, length: 186.4, maintProgram: "MB Prepaid", maintMonths: 12 },
  { id: "gle350", name: "Mercedes GLE 350", make: "Mercedes-Benz", type: "Gas", class: "Mid-Size", msrp: 63150, mpg: 24, miPerKwh: null, hp: 255, seats: 5, cargo: 33.3, length: 194.3, maintProgram: "MB Prepaid", maintMonths: 12 },
  { id: "bronco-sport", name: "Ford Bronco Sport Big Bend", make: "Ford", type: "Gas", class: "Compact", msrp: 33650, mpg: 28, miPerKwh: null, hp: 181, seats: 5, cargo: 32.5, length: 172.7, maintProgram: "None", maintMonths: 0 },
  { id: "mache", name: "Ford Mach-E Select", make: "Ford", type: "EV", class: "Compact", msrp: 44995, mpg: null, miPerKwh: 3.4, hp: 266, seats: 5, cargo: 29.7, length: 186.7, maintProgram: "None", maintMonths: 0 },
  { id: "bronco", name: "Ford Bronco 4-Door Big Bend", make: "Ford", type: "Gas", class: "Mid-Size", msrp: 40075, mpg: 21, miPerKwh: null, hp: 275, seats: 5, cargo: 35.6, length: 189.4, maintProgram: "None", maintMonths: 0 },
  { id: "rogue-sv", name: "Nissan Rogue SV", make: "Nissan", type: "Gas", class: "Compact", msrp: 32710, mpg: 33, miPerKwh: null, hp: 201, seats: 5, cargo: 36.3, length: 184.5, maintProgram: "None", maintMonths: 0 },
  { id: "rogue-plat", name: "Nissan Rogue Platinum AWD", make: "Nissan", type: "Gas", class: "Compact", msrp: 40620, mpg: 30, miPerKwh: null, hp: 201, seats: 5, cargo: 36.3, length: 184.5, maintProgram: "None", maintMonths: 0 },
  { id: "pathfinder", name: "Nissan Pathfinder SV 2WD", make: "Nissan", type: "Gas", class: "3-Row", msrp: 38210, mpg: 24, miPerKwh: null, hp: 284, seats: 8, cargo: 16.6, length: 198.4, maintProgram: "None", maintMonths: 0 },
  { id: "murano", name: "Nissan Murano SV AWD", make: "Nissan", type: "Gas", class: "Mid-Size", msrp: 42520, mpg: 26, miPerKwh: null, hp: 260, seats: 5, cargo: 32.1, length: 192.8, maintProgram: "None", maintMonths: 0 },
  { id: "prologue-ex", name: "Honda Prologue EX 2WD", make: "Honda", type: "EV", class: "Mid-Size", msrp: 48795, mpg: null, miPerKwh: 3.3, hp: 210, seats: 5, cargo: 31.0, length: 192.4, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "prologue-tour", name: "Honda Prologue Touring 2WD", make: "Honda", type: "EV", class: "Mid-Size", msrp: 52795, mpg: null, miPerKwh: 3.3, hp: 210, seats: 5, cargo: 31.0, length: 192.4, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "prologue-elite", name: "Honda Prologue Elite AWD", make: "Honda", type: "EV", class: "Mid-Size", msrp: 57495, mpg: null, miPerKwh: 3.1, hp: 288, seats: 5, cargo: 31.0, length: 192.4, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "crv-hybrid-ts", name: "Honda CR-V Hybrid Trailsport AWD", make: "Honda", type: "Hybrid", class: "Compact", msrp: 39845, mpg: 40, miPerKwh: null, hp: 204, seats: 5, cargo: 36.3, length: 184.8, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "crv-hybrid-sl", name: "Honda CR-V Hybrid Sport L 2WD", make: "Honda", type: "Hybrid", class: "Compact", msrp: 35450, mpg: 43, miPerKwh: null, hp: 204, seats: 5, cargo: 36.3, length: 184.8, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "crv-hybrid-st", name: "Honda CR-V Hybrid Sport Touring AWD", make: "Honda", type: "Hybrid", class: "Compact", msrp: 41245, mpg: 40, miPerKwh: null, hp: 204, seats: 5, cargo: 36.3, length: 184.8, maintProgram: "Honda 2yr/24k", maintMonths: 24 },
  { id: "cx30", name: "Mazda CX-30 S Select Sport", make: "Mazda", type: "Gas", class: "Subcompact", msrp: 27650, mpg: 30, miPerKwh: null, hp: 191, seats: 5, cargo: 20.2, length: 173.0, maintProgram: "None", maintMonths: 0 },
  { id: "cx30-aire", name: "Mazda CX-30 S Aire Edition", make: "Mazda", type: "Gas", class: "Subcompact", msrp: 29450, mpg: 30, miPerKwh: null, hp: 191, seats: 5, cargo: 20.2, length: 173.0, maintProgram: "None", maintMonths: 0 },
  { id: "cx5", name: "Mazda CX-5 S Preferred", make: "Mazda", type: "Gas", class: "Compact", msrp: 32150, mpg: 28, miPerKwh: null, hp: 187, seats: 5, cargo: 30.8, length: 179.1, maintProgram: "None", maintMonths: 0 },
  { id: "cx50", name: "Mazda CX-50 2.5 Turbo AWD", make: "Mazda", type: "Gas", class: "Compact", msrp: 42300, mpg: 27, miPerKwh: null, hp: 256, seats: 5, cargo: 31.4, length: 185.8, maintProgram: "None", maintMonths: 0 },
  { id: "equinox-ev", name: "Chevy Equinox EV 2LT", make: "Chevrolet", type: "EV", class: "Compact", msrp: 43295, mpg: null, miPerKwh: 3.4, hp: 213, seats: 5, cargo: 26.9, length: 190.3, maintProgram: "None", maintMonths: 0 },
  { id: "rdx", name: "Acura RDX A-Spec FWD", make: "Acura", type: "Gas", class: "Compact", msrp: 47045, mpg: 26, miPerKwh: null, hp: 272, seats: 5, cargo: 29.5, length: 187.4, maintProgram: "None", maintMonths: 0 },
  { id: "mdx", name: "Acura MDX Tech FWD", make: "Acura", type: "Gas", class: "3-Row", msrp: 58550, mpg: 24, miPerKwh: null, hp: 290, seats: 7, cargo: 18.1, length: 198.4, maintProgram: "None", maintMonths: 0 },
  { id: "4runner-sr5", name: "Toyota 4Runner SR5 4x4", make: "Toyota", type: "Gas", class: "Mid-Size", msrp: 44080, mpg: 21, miPerKwh: null, hp: 278, seats: 5, cargo: 40.0, length: 193.5, maintProgram: "Toyota 2yr/25k", maintMonths: 24 },
  { id: "4runner-trd", name: "Toyota 4Runner TRD Sport", make: "Toyota", type: "Gas", class: "Mid-Size", msrp: 48000, mpg: 21, miPerKwh: null, hp: 278, seats: 5, cargo: 40.0, length: 193.5, maintProgram: "Toyota 2yr/25k", maintMonths: 24 },
  { id: "bz4x", name: "Toyota BZ4X XLE Plus", make: "Toyota", type: "EV", class: "Compact", msrp: 44645, mpg: null, miPerKwh: 3.1, hp: 201, seats: 5, cargo: 27.7, length: 184.6, maintProgram: "Toyota 2yr/25k", maintMonths: 24 },
  { id: "gv70", name: "Genesis GV70 Base AWD", make: "Genesis", type: "Gas", class: "Compact", msrp: 46450, mpg: 25, miPerKwh: null, hp: 300, seats: 5, cargo: 28.9, length: 185.0, maintProgram: "Genesis 3yr/36k", maintMonths: 36 },
  { id: "ux300h", name: "Lexus UX 300h Base", make: "Lexus", type: "Hybrid", class: "Subcompact", msrp: 39025, mpg: 42, miPerKwh: null, hp: 196, seats: 5, cargo: 17.1, length: 177.0, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "rz350e", name: "Lexus RZ 350e Base", make: "Lexus", type: "EV", class: "Compact", msrp: 57125, mpg: null, miPerKwh: 3.1, hp: 308, seats: 5, cargo: 28.7, length: 186.8, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "rz350e-prem", name: "Lexus RZ 350e Premium", make: "Lexus", type: "EV", class: "Compact", msrp: 62125, mpg: null, miPerKwh: 3.1, hp: 308, seats: 5, cargo: 28.7, length: 186.8, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "rx350", name: "Lexus RX 350 Premium", make: "Lexus", type: "Gas", class: "Mid-Size", msrp: 55000, mpg: 26, miPerKwh: null, hp: 275, seats: 5, cargo: 29.6, length: 192.5, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "rx350h", name: "Lexus RX 350h Premium", make: "Lexus", type: "Hybrid", class: "Mid-Size", msrp: 60000, mpg: 33, miPerKwh: null, hp: 246, seats: 5, cargo: 29.6, length: 192.5, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "nx450h", name: "Lexus NX 450h+ Premium", make: "Lexus", type: "PHEV", class: "Compact", msrp: 59600, mpg: 36, miPerKwh: null, hp: 302, seats: 5, cargo: 22.7, length: 184.8, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "nx350h", name: "Lexus NX 350h", make: "Lexus", type: "Hybrid", class: "Compact", msrp: 44640, mpg: 39, miPerKwh: null, hp: 239, seats: 5, cargo: 22.7, length: 184.8, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "tx350", name: "Lexus TX 350 Base", make: "Lexus", type: "Gas", class: "3-Row", msrp: 58250, mpg: 24, miPerKwh: null, hp: 275, seats: 7, cargo: 21.0, length: 199.0, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "tx350-prem", name: "Lexus TX 350 Premium FWD", make: "Lexus", type: "Gas", class: "3-Row", msrp: 64250, mpg: 24, miPerKwh: null, hp: 275, seats: 7, cargo: 21.0, length: 199.0, maintProgram: "Lexus 2yr/25k", maintMonths: 24 },
  { id: "q5-pp-loaner", name: "Audi Q5 Premium Plus Loaner", make: "Audi", type: "Gas", class: "Compact", msrp: 52400, mpg: 26, miPerKwh: null, hp: 261, seats: 5, cargo: 25.8, length: 186.6, maintProgram: "None", maintMonths: 0 },
  { id: "q4-etron", name: "Audi Q4 E-tron PP Loaner", make: "Audi", type: "EV", class: "Compact", msrp: 54800, mpg: null, miPerKwh: 3.3, hp: 295, seats: 5, cargo: 24.8, length: 180.7, maintProgram: "None", maintMonths: 0 },
  { id: "q5-sb", name: "Audi Q5 Sportback Premium Plus", make: "Audi", type: "Gas", class: "Compact", msrp: 56400, mpg: 26, miPerKwh: null, hp: 261, seats: 5, cargo: 21.8, length: 186.6, maintProgram: "None", maintMonths: 0 },
  { id: "q7", name: "Audi Q7 45 Premium Demo", make: "Audi", type: "Gas", class: "3-Row", msrp: 62800, mpg: 23, miPerKwh: null, hp: 261, seats: 7, cargo: 14.2, length: 199.6, maintProgram: "None", maintMonths: 0 },
  { id: "xc60", name: "Volvo XC60", make: "Volvo", type: "Gas", class: "Compact", msrp: 47750, mpg: 28, miPerKwh: null, hp: 247, seats: 5, cargo: 22.4, length: 184.6, maintProgram: "Volvo 3yr/30k", maintMonths: 36 },
  { id: "xc90-t8", name: "Volvo XC90 T8 Plus", make: "Volvo", type: "PHEV", class: "3-Row", msrp: 76390, mpg: 28, miPerKwh: null, hp: 455, seats: 7, cargo: 15.8, length: 194.8, maintProgram: "Volvo 3yr/30k", maintMonths: 36 },
  { id: "xc90-b5", name: "Volvo XC90 B5 Plus", make: "Volvo", type: "Gas", class: "3-Row", msrp: 60890, mpg: 27, miPerKwh: null, hp: 247, seats: 7, cargo: 15.8, length: 194.8, maintProgram: "Volvo 3yr/30k", maintMonths: 36 },
  { id: "wrangler", name: "Jeep Wrangler Sport S 4x4", make: "Jeep", type: "Gas", class: "Mid-Size", msrp: 41885, mpg: 22, miPerKwh: null, hp: 285, seats: 5, cargo: 31.7, length: 188.4, maintProgram: "Jeep 2yr", maintMonths: 24 },
  { id: "x1", name: "BMW X1", make: "BMW", type: "Gas", class: "Subcompact", msrp: 41400, mpg: 30, miPerKwh: null, hp: 241, seats: 5, cargo: 27.6, length: 177.2, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "x3", name: "BMW X3", make: "BMW", type: "Gas", class: "Compact", msrp: 50600, mpg: 27, miPerKwh: null, hp: 248, seats: 5, cargo: 28.7, length: 186.6, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "x3-msport", name: "BMW X3 M Sport", make: "BMW", type: "Gas", class: "Compact", msrp: 56600, mpg: 27, miPerKwh: null, hp: 248, seats: 5, cargo: 28.7, length: 186.6, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "x5", name: "BMW X5", make: "BMW", type: "Gas", class: "Mid-Size", msrp: 67600, mpg: 24, miPerKwh: null, hp: 375, seats: 5, cargo: 33.9, length: 194.3, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "x5-msport", name: "BMW X5 M Sport", make: "BMW", type: "Gas", class: "Mid-Size", msrp: 73600, mpg: 24, miPerKwh: null, hp: 375, seats: 5, cargo: 33.9, length: 194.3, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "x7", name: "BMW X7", make: "BMW", type: "Gas", class: "3-Row", msrp: 80600, mpg: 22, miPerKwh: null, hp: 375, seats: 7, cargo: 48.7, length: 203.3, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "ix40", name: "BMW iX xDrive40", make: "BMW", type: "EV", class: "Mid-Size", msrp: 89100, mpg: null, miPerKwh: 3.1, hp: 322, seats: 5, cargo: 35.5, length: 193.4, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "ix50", name: "BMW iX xDrive50", make: "BMW", type: "EV", class: "Mid-Size", msrp: 93300, mpg: null, miPerKwh: 3.1, hp: 516, seats: 5, cargo: 35.5, length: 193.4, maintProgram: "BMW 3yr/36k", maintMonths: 36 },
  { id: "macan-ev", name: "Porsche Macan EV CPO", make: "Porsche", type: "EV", class: "Compact", msrp: 80450, mpg: null, miPerKwh: 2.9, hp: 402, seats: 5, cargo: 22.1, length: 188.8, maintProgram: "None", maintMonths: 0 },
];

const FALLBACK_DEALS = [
  { vehicleId: "kona-se", broker: "Coastline Auto", payment: 95, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "kona-se", broker: "CMG", payment: 95, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "kona-se", broker: "Advanced Auto", payment: 109, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "kona-sel", broker: "CMG", payment: 159, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "tucson-se", broker: "Coastline Auto", payment: 209, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "tucson-se", broker: "CMG", payment: 209, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "tucson-sel", broker: "CMG", payment: 225, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "tucson-hybrid", broker: "CMG", payment: 252, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ioniq5-se-rwd", broker: "Advanced Auto", payment: 199, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq5-sel-rwd", broker: "Advanced Auto", payment: 229, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq5-se", broker: "Coastline Auto", payment: 249, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ioniq5-sel", broker: "Coastline Auto", payment: 269, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ioniq5-ltd-rwd", broker: "Advanced Auto", payment: 329, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq5-ltd", broker: "Coastline Auto", payment: 359, das: 3000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ioniq9-se", broker: "Coastline Auto", payment: 442, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ioniq9-se", broker: "Advanced Auto", payment: 399, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq9-se", broker: "GCauto", payment: 408, das: 3000, term: 24, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "ioniq9-sel", broker: "Advanced Auto", payment: 459, das: 3000, term: 36, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq9-sel", broker: "GCauto", payment: 462, das: 3000, term: 24, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "ioniq9-ltd", broker: "Advanced Auto", payment: 529, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "ioniq9-call", broker: "Advanced Auto", payment: 619, das: 3000, term: 24, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "trailblazer", broker: "EZ Auto", payment: 199, das: 3000, term: 36, miles: 10000, fee: 0, req: "Conquest" },
  { vehicleId: "crosstrek", broker: "EZ Auto", payment: 215, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "forester-base", broker: "EZ Auto", payment: 235, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "forester-prem", broker: "EZ Auto", payment: 265, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "solterra", broker: "EZ Auto", payment: 279, das: 3000, term: 36, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "gla250", broker: "GCauto", payment: 169, das: 3500, term: 24, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "gla250", broker: "Coastline Auto", payment: 159, das: 3500, term: 24, miles: 7500, fee: 499, req: "Conquest+Fleet" },
  { vehicleId: "gla250", broker: "Coastline Auto", payment: 179, das: 3500, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "glb250", broker: "GCauto", payment: 169, das: 3500, term: 24, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "glb250", broker: "Coastline Auto", payment: 179, das: 3500, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "glb250", broker: "LuxConcierge", payment: 219, das: 2500, term: 24, miles: 7500, fee: 999, req: "Conquest+Fleet" },
  { vehicleId: "glb250", broker: "EZ Auto", payment: 223, das: 3000, term: 24, miles: 7500, fee: 0, req: "AAA/Fleet+Conquest" },
  { vehicleId: "glc300", broker: "Aguiling Auto", payment: 279, das: 3000, term: 24, miles: 7500, fee: 0, req: "Conquest" },
  { vehicleId: "glc300", broker: "GCauto", payment: 269, das: 3500, term: 24, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "glc300", broker: "LuxConcierge", payment: 275, das: 2500, term: 24, miles: 7500, fee: 999, req: "Conquest+Fleet" },
  { vehicleId: "glc300", broker: "Coastline Auto", payment: 269, das: 3500, term: 24, miles: 7500, fee: 499, req: "Fleet+Conquest" },
  { vehicleId: "glc300", broker: "Coastline Auto", payment: 279, das: 3500, term: 24, miles: 7500, fee: 499, req: "Fleet+Conquest" },
  { vehicleId: "glc300", broker: "Coastline Auto", payment: 299, das: 3000, term: 24, miles: 7500, fee: 0, req: "Conquest" },
  { vehicleId: "gle350", broker: "LuxConcierge", payment: 449, das: 2500, term: 24, miles: 7500, fee: 999, req: "Conquest+Fleet" },
  { vehicleId: "gle350", broker: "Aguiling Auto", payment: 529, das: 3000, term: 24, miles: 7500, fee: 0, req: "Conquest" },
  { vehicleId: "bronco-sport", broker: "CarWise", payment: 270, das: 3000, term: 36, miles: 10500, fee: 0, req: "Toyota/Jeep Conquest" },
  { vehicleId: "mache", broker: "CarWise", payment: 399, das: 3000, term: 36, miles: 10500, fee: 0, req: "Tesla/Polestar Conquest" },
  { vehicleId: "bronco", broker: "CarWise", payment: 499, das: 3000, term: 36, miles: 10500, fee: 0, req: "None" },
  { vehicleId: "rogue-sv", broker: "Nissan of Irvine", payment: 329, das: 2000, term: 36, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "rogue-plat", broker: "Nissan of Irvine", payment: 369, das: 2000, term: 36, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "pathfinder", broker: "Nissan of Irvine", payment: 299, das: 2000, term: 18, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "murano", broker: "Nissan of Irvine", payment: 368, das: 2000, term: 24, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "prologue-ex", broker: "Beach Cities", payment: 309, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "prologue-tour", broker: "Beach Cities", payment: 332, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "prologue-elite", broker: "Beach Cities", payment: 438, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "crv-hybrid-ts", broker: "Beach Cities", payment: 359, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "crv-hybrid-sl", broker: "Beach Cities", payment: 360, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "crv-hybrid-st", broker: "Beach Cities", payment: 379, das: 2600, term: 36, miles: 10000, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "cx30", broker: "Coastline Auto", payment: 279, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "cx30-aire", broker: "EZ Auto", payment: 295, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "cx5", broker: "EZ Auto", payment: 349, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "cx50", broker: "Coastline Auto", payment: 399, das: 3000, term: 36, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "equinox-ev", broker: "EZ Auto", payment: 399, das: 2000, term: 39, miles: 10000, fee: 0, req: "Lease/Conquest/GM Rewards" },
  { vehicleId: "rdx", broker: "Beach Cities", payment: 365, das: 2600, term: 36, miles: 7500, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "mdx", broker: "Beach Cities", payment: 595, das: 2600, term: 36, miles: 7500, fee: 595, req: "Conquest/Loyalty" },
  { vehicleId: "4runner-sr5", broker: "Beach Cities", payment: 399, das: 1500, term: 24, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "4runner-trd", broker: "EZ Auto", payment: 499, das: 3000, term: 39, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "bz4x", broker: "EZ Auto", payment: 409, das: 3000, term: 36, miles: 10000, fee: 0, req: "None" },
  { vehicleId: "gv70", broker: "Coastline Auto", payment: 339, das: 2000, term: 24, miles: 7500, fee: 499, req: "None" },
  { vehicleId: "ux300h", broker: "Platinum Motor", payment: 338, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "ux300h", broker: "SRK Motors", payment: 354, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rz350e", broker: "Platinum Motor", payment: 349, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rz350e", broker: "SRK Motors", payment: 389, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rz350e-prem", broker: "Platinum Motor", payment: 379, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rx350", broker: "Platinum Motor", payment: 510, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rx350", broker: "SRK Motors", payment: 560, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rx350", broker: "EZ Auto", payment: 559, das: 2500, term: 39, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "rx350h", broker: "SRK Motors", payment: 659, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "rx350h", broker: "Platinum Motor", payment: 645, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "nx450h", broker: "Legends Auto", payment: 509, das: 3000, term: 39, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "nx350h", broker: "Legends Auto", payment: 559, das: 3000, term: 39, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "tx350", broker: "Platinum Motor", payment: 530, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "tx350", broker: "EZ Auto", payment: 569, das: 2500, term: 39, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "tx350-prem", broker: "Platinum Motor", payment: 625, das: 3000, term: 39, miles: 7500, fee: 599, req: "None" },
  { vehicleId: "q5-pp-loaner", broker: "Coastline Auto", payment: 349, das: 3000, term: 39, miles: 7500, fee: 699, req: "None" },
  { vehicleId: "q4-etron", broker: "LuxConcierge", payment: 379, das: 2500, term: 24, miles: 7500, fee: 999, req: "None" },
  { vehicleId: "q5-sb", broker: "LuxConcierge", payment: 509, das: 3000, term: 39, miles: 7500, fee: 999, req: "None" },
  { vehicleId: "q7", broker: "LuxConcierge", payment: 579, das: 3000, term: 36, miles: 7500, fee: 999, req: "None" },
  { vehicleId: "xc60", broker: "GCauto", payment: 394, das: 3000, term: 36, miles: 7500, fee: 699, req: "Loyalty+MSD" },
  { vehicleId: "xc90-t8", broker: "GCauto", payment: 462, das: 3000, term: 24, miles: 7500, fee: 699, req: "Loyalty+MSD" },
  { vehicleId: "xc90-b5", broker: "GCauto", payment: 488, das: 3000, term: 24, miles: 7500, fee: 699, req: "Loyalty+MSD" },
  { vehicleId: "wrangler", broker: "EZ Auto", payment: 359, das: 3000, term: 36, miles: 7500, fee: 0, req: "None" },
  { vehicleId: "x1", broker: "Legends Auto", payment: 374, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "x3", broker: "Legends Auto", payment: 423, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "x3-msport", broker: "Legends Auto", payment: 463, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "x5", broker: "GCauto", payment: 671, das: 3500, term: 39, miles: 7500, fee: 699, req: "Loyalty" },
  { vehicleId: "x5", broker: "Legends Auto", payment: 691, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "x5-msport", broker: "Legends Auto", payment: 750, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "x7", broker: "GCauto", payment: 853, das: 3500, term: 39, miles: 7500, fee: 699, req: "Loyalty" },
  { vehicleId: "x7", broker: "Legends Auto", payment: 881, das: 3000, term: 39, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "ix40", broker: "GCauto", payment: 501, das: 3500, term: 36, miles: 7500, fee: 699, req: "Loyalty" },
  { vehicleId: "ix50", broker: "Legends Auto", payment: 525, das: 3000, term: 36, miles: 7500, fee: 699, req: "Loyalty+10 MSD" },
  { vehicleId: "macan-ev", broker: "Coastline Auto", payment: 779, das: 5000, term: 24, miles: 10000, fee: 599, req: "None" },
];

const FALLBACK_HISTORY = {};

// Make App available globally for script-tag loading, and as ES module export
if (typeof window !== 'undefined') window.App = App;
export default App;
