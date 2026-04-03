import React, { useState, useEffect, useMemo } from 'react';
import { 
  LayoutDashboard, Wallet, Car, Users, Plus, X, Trash2, 
  Fuel, Wrench, HandCoins, History, PawPrint, CheckCircle2, ArrowRight,
  TrendingUp, TrendingDown, CalendarDays, Filter
} from 'lucide-react';

// Helper for Fiscal Year Calculation (India Standard: Apr 1 - Mar 31)
const getFiscalYear = (dateStr) => {
  if (!dateStr) return 'FY Unknown';
  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  return month >= 4 
    ? `FY ${year.toString().slice(-2)}-${(year + 1).toString().slice(-2)}` 
    : `FY ${(year - 1).toString().slice(-2)}-${year.toString().slice(-2)}`;
};

// Simple Modal Wrapper
const Modal = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-950/95 backdrop-blur-xl">
    <div className="bg-[#020617] border border-white/5 w-full max-w-xl rounded-[3rem] shadow-2xl p-12 relative overflow-hidden animate-in zoom-in duration-300">
       <div className="flex justify-between items-center mb-10 border-b border-white/5 pb-8">
          <h3 className="text-2xl font-black text-white uppercase tracking-tighter">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-600 hover:text-white transition-colors" title="Close Modal"><X size={28}/></button>
       </div>
       {children}
    </div>
  </div>
);

const App = () => {
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [activeModal, setActiveModal] = useState(null);
  const [entryType, setEntryType] = useState('Fuel');

  // Time Filters State
  const [filterMonth, setFilterMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  
  const [filterFY, setFilterFY] = useState(() => {
    const d = new Date();
    return getFiscalYear(d.toISOString());
  });

  // --- DATABASE ---
  const [db, setDb] = useState(() => {
    const saved = localStorage.getItem('balaji_sleek_v2');
    return saved ? JSON.parse(saved) : {
      accounts: [],   // Custom Banks/Cash
      vehicles: [],   
      drivers: [],    
      vendors: [],    
      transactions: [], 
      creditors: []   
    };
  });

  useEffect(() => {
    localStorage.setItem('balaji_sleek_v2', JSON.stringify(db));
  }, [db]);

  // --- CORE LOGIC ---
  const addItem = (table, item) => {
    setDb(prev => ({ ...prev, [table]: [{ ...item, id: Date.now() }, ...prev[table]] }));
    setActiveModal(null);
  };

  const deleteItem = (table, id) => {
    if(window.confirm("Delete this record?")) {
      setDb(prev => ({ ...prev, [table]: prev[table].filter(i => i.id !== id) }));
    }
  };

  const handleTransaction = (formData) => {
    const amount = parseFloat(formData.get('amount'));
    const accId = formData.get('accountId');
    const method = formData.get('method');
    const isKhata = method === 'Khata (Pay Later)';
    const vehicleId = formData.get('vehicleId');
    const vehicle = db.vehicles.find(v => v.id.toString() === vehicleId);

    const newTx = {
      id: Date.now(),
      date: formData.get('date'),
      type: entryType,
      reg: vehicle?.reg || 'General',
      amount,
      method,
      account: isKhata ? 'KHATA' : db.accounts.find(a => a.id.toString() === accId)?.name,
      details: entryType === 'Fuel' 
        ? `${formData.get('liters')}L | Odo: ${formData.get('currKms')} | Avg: ${((parseFloat(formData.get('currKms')) - parseFloat(formData.get('prevKms'))) / parseFloat(formData.get('liters'))).toFixed(2)}` 
        : formData.get('details')
    };

    setDb(prev => ({
      ...prev,
      // Update account balance only if NOT Khata
      accounts: isKhata ? prev.accounts : prev.accounts.map(a => a.id.toString() === accId 
        ? { ...a, balance: entryType === 'Income' ? a.balance + amount : a.balance - amount } 
        : a),
      // Update vehicle Odo
      vehicles: prev.vehicles.map(v => v.id.toString() === vehicleId ? { ...v, odo: parseFloat(formData.get('currKms') || formData.get('serviceKm') || v.odo) } : v),
      transactions: [newTx, ...prev.transactions],
      // Add to Khata/Creditors if applicable
      creditors: isKhata ? [{ id: Date.now(), vendor: formData.get('vendor'), amount, date: newTx.date, reg: newTx.reg, status: 'Pending' }, ...prev.creditors] : prev.creditors
    }));
    setActiveModal(null);
  };

  // --- ADVANCED ANALYTICS ---
  const stats = useMemo(() => {
    // 1. Overall Live Balances
    const liquidity = db.accounts.reduce((a, b) => a + b.balance, 0);
    const khata = db.creditors.reduce((a, b) => a + b.amount, 0);

    // 2. Discover Available Fiscal Years
    const availableFYs = Array.from(new Set([filterFY, ...db.transactions.map(tx => getFiscalYear(tx.date))])).sort().reverse();

    // 3. Fiscal Year Stats (Master Summary)
    const fyTxs = db.transactions.filter(tx => getFiscalYear(tx.date) === filterFY);
    const fyIncome = fyTxs.filter(t => t.type === 'Income').reduce((sum, t) => sum + t.amount, 0);
    const fyExpense = fyTxs.filter(t => t.type !== 'Income').reduce((sum, t) => sum + t.amount, 0);

    // 4. Monthly Stats (Segregation)
    const moTxs = db.transactions.filter(tx => tx.date.startsWith(filterMonth));
    const moIncome = moTxs.filter(t => t.type === 'Income').reduce((sum, t) => sum + t.amount, 0);
    const moExpense = moTxs.filter(t => t.type !== 'Income').reduce((sum, t) => sum + t.amount, 0);
    
    // Per-Vehicle Monthly Segregation
    const moVehicleExp = {};
    moTxs.filter(t => t.type !== 'Income').forEach(tx => {
      if(tx.reg !== 'General') {
        moVehicleExp[tx.reg] = (moVehicleExp[tx.reg] || 0) + tx.amount;
      }
    });

    return {
      liquidity, khata,
      availableFYs, fyIncome, fyExpense, fyNet: fyIncome - fyExpense,
      moTxs, moIncome, moExpense, moVehicleExp
    };
  }, [db, filterFY, filterMonth]);

  return (
    <div className="flex bg-[#020617] min-h-screen text-slate-300 font-sans selection:bg-emerald-500/30">
      
      {/* SIDEBAR */}
      <nav className="w-72 border-r border-white/5 p-8 flex flex-col h-screen sticky top-0 bg-[#020617] shrink-0">
        <div className="flex items-center gap-3 mb-12 px-2">
          <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.3)]">
            <PawPrint className="text-slate-950 fill-current" size={22} />
          </div>
          <span className="text-xl font-black text-white tracking-tighter">PUR</span>
        </div>
        <div className="space-y-1.5 flex-grow">
          {['Dashboard', 'Money', 'Transactions', 'Vehicles', 'Drivers', 'Vendors'].map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all duration-300 ${activeTab === tab ? 'bg-white/5 text-emerald-400 border border-white/10 shadow-xl font-bold' : 'text-slate-500 hover:bg-white/5'}`}>
              <span className="text-xs uppercase tracking-widest">{tab}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* MAIN STAGE */}
      <main className="flex-1 p-12 max-w-7xl mx-auto w-full pb-32 overflow-y-auto">
        <header className="flex justify-between items-end mb-16">
          <h1 className="text-6xl font-black text-white tracking-tighter uppercase">{activeTab}</h1>
          {['Money', 'Vehicles', 'Drivers', 'Vendors'].includes(activeTab) && (
            <button type="button" onClick={() => setActiveModal(`add${activeTab}`)} className="bg-emerald-500 text-slate-950 px-8 py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest hover:scale-105 active:scale-95 transition-all shadow-xl shadow-emerald-500/20">
              + {activeTab === 'Money' ? 'New Account' : `New ${activeTab.slice(0, -1)}`}
            </button>
          )}
        </header>

        {/* DASHBOARD SUMMARY */}
        {activeTab === 'Dashboard' && (
          <div className="space-y-12">
            
            {/* LIVE BALANCES */}
            <div>
              <div className="text-xs font-black text-slate-500 uppercase tracking-widest mb-6 px-2">Current Live Status</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-emerald-500/5 border border-emerald-500/10 p-12 rounded-[3rem] relative overflow-hidden group">
                   <div className="text-[10px] font-black text-emerald-500 uppercase tracking-[0.2em] mb-4">Total Liquidity</div>
                   <div className="text-5xl font-black text-white">₹{stats.liquidity.toLocaleString()}</div>
                   <Wallet className="absolute -right-8 -bottom-8 text-emerald-500/10 group-hover:scale-110 transition-transform duration-500" size={160} />
                </div>
                <div className="bg-rose-500/5 border border-rose-500/10 p-12 rounded-[3rem] relative overflow-hidden group">
                   <div className="text-[10px] font-black text-rose-500 uppercase tracking-[0.2em] mb-4">Unpaid Khata</div>
                   <div className="text-5xl font-black text-white">₹{stats.khata.toLocaleString()}</div>
                   <HandCoins className="absolute -right-8 -bottom-8 text-rose-500/10 group-hover:scale-110 transition-transform duration-500" size={160} />
                </div>
              </div>
            </div>

            {/* FISCAL YEAR SUMMARY */}
            <div className="bg-white/[0.02] border border-white/5 rounded-[3rem] p-10">
              <div className="flex justify-between items-center mb-10 border-b border-white/5 pb-8">
                <div className="flex items-center gap-4">
                  <CalendarDays className="text-emerald-500" />
                  <h3 className="text-xl font-black text-white uppercase tracking-tighter">Master Fiscal Year Summary</h3>
                </div>
                <select 
                  value={filterFY} 
                  onChange={(e) => setFilterFY(e.target.value)}
                  className="bg-[#020617] border border-white/10 text-white p-3 rounded-xl outline-none focus:border-emerald-500 text-xs font-bold uppercase tracking-widest appearance-none cursor-pointer"
                >
                  {stats.availableFYs.map(fy => <option key={fy} value={fy}>{fy}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                 <div className="bg-[#020617] border border-white/5 p-8 rounded-3xl">
                   <div className="flex items-center gap-2 mb-2 text-emerald-500">
                     <TrendingUp size={16} /> <span className="text-[10px] font-black uppercase tracking-widest">Total Income</span>
                   </div>
                   <div className="text-3xl font-black text-white">₹{stats.fyIncome.toLocaleString()}</div>
                 </div>
                 <div className="bg-[#020617] border border-white/5 p-8 rounded-3xl">
                   <div className="flex items-center gap-2 mb-2 text-rose-500">
                     <TrendingDown size={16} /> <span className="text-[10px] font-black uppercase tracking-widest">Total Expense</span>
                   </div>
                   <div className="text-3xl font-black text-white">₹{stats.fyExpense.toLocaleString()}</div>
                 </div>
                 <div className="bg-[#020617] border border-white/5 p-8 rounded-3xl">
                   <div className="flex items-center gap-2 mb-2 text-sky-500">
                     <Wallet size={16} /> <span className="text-[10px] font-black uppercase tracking-widest">Net Flow</span>
                   </div>
                   <div className={`text-3xl font-black ${stats.fyNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                     {stats.fyNet >= 0 ? '+' : '-'}₹{Math.abs(stats.fyNet).toLocaleString()}
                   </div>
                 </div>
              </div>
            </div>
          </div>
        )}

        {/* MONEY / ACCOUNTS LIST */}
        {activeTab === 'Money' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {db.accounts.map(acc => (
              <div key={acc.id} className="bg-white/[0.03] border border-white/5 p-8 rounded-[2rem] group hover:border-emerald-500/30 transition-all relative">
                <div className="flex justify-between items-start mb-6">
                   <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{acc.type}</div>
                   <button type="button" onClick={() => deleteItem('accounts', acc.id)} className="text-slate-700 hover:text-rose-500 p-2 hover:bg-white/5 rounded-xl transition-colors absolute top-6 right-6" title="Delete Account"><Trash2 size={20}/></button>
                </div>
                <div className="text-2xl font-black text-white tracking-tight pr-8">{acc.name}</div>
                <div className="text-3xl font-black text-emerald-400 mt-4 font-mono">₹{acc.balance.toLocaleString()}</div>
              </div>
            ))}
            {db.accounts.length === 0 && <div className="col-span-full py-20 text-center border-2 border-dashed border-white/5 rounded-[3rem] text-slate-500 uppercase tracking-widest text-xs font-bold">Add your Bank, GPay, or Cash box accounts to track money.</div>}
          </div>
        )}

        {/* VEHICLE LIST (Monthly Segregation added) */}
        {activeTab === 'Vehicles' && (
          <div>
            <div className="flex items-center justify-between mb-8 px-2">
              <div className="text-xs font-black text-slate-500 uppercase tracking-widest">Vehicle Fleet Overview</div>
              <input 
                type="month" 
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="bg-white/[0.05] border border-white/10 p-2.5 rounded-xl text-emerald-400 font-mono text-xs outline-none focus:border-emerald-500 cursor-pointer"
                title="Select month to see vehicle specific expenses"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {db.vehicles.map(v => (
                <div key={v.id} className="bg-white/[0.03] border border-white/5 p-8 rounded-[2rem] flex justify-between items-center group hover:border-white/10 transition-all">
                  <div className="w-full">
                      <div className="flex justify-between items-start w-full">
                        <div className="text-3xl font-black text-white tracking-tighter uppercase">{v.reg}</div>
                        <button type="button" onClick={() => deleteItem('vehicles', v.id)} className="text-slate-700 hover:text-rose-500 p-3 hover:bg-white/5 rounded-xl transition-colors -mt-2 -mr-2" title="Delete Vehicle"><Trash2 size={22}/></button>
                      </div>
                      <div className="text-sm text-slate-500 mt-1 uppercase font-bold tracking-widest mb-4">{v.model} <span className="mx-2">|</span> <span className="text-sky-500">{v.odo} KM</span></div>
                      
                      {/* Monthly Segregation Block */}
                      <div className="bg-[#020617] border border-white/5 p-4 rounded-2xl flex justify-between items-center">
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Exp ({new Date(filterMonth).toLocaleString('default', { month: 'short' })})</span>
                        <span className="text-sm font-black text-rose-400 font-mono">₹{(stats.moVehicleExp[v.reg] || 0).toLocaleString()}</span>
                      </div>
                  </div>
                </div>
              ))}
              {db.vehicles.length === 0 && <div className="col-span-full py-20 text-center border-2 border-dashed border-white/5 rounded-[3rem] text-slate-500 uppercase tracking-widest text-xs font-bold">No vehicles registered yet.</div>}
            </div>
          </div>
        )}

        {/* DRIVERS LIST */}
        {activeTab === 'Drivers' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
             {db.drivers.map(d => (
               <div key={d.id} className="bg-white/[0.03] border border-white/5 p-8 rounded-[2rem] flex justify-between items-center group hover:border-white/10 transition-all">
                 <div>
                    <div className="text-3xl font-black text-white tracking-tighter uppercase">{d.name}</div>
                    <div className="text-sm text-slate-500 mt-1 uppercase font-bold tracking-widest">{d.license} <span className="mx-2">|</span> <span className="text-emerald-500">{d.phone}</span></div>
                 </div>
                 <button type="button" onClick={() => deleteItem('drivers', d.id)} className="text-slate-700 hover:text-rose-500 p-3 hover:bg-white/5 rounded-xl transition-colors" title="Delete Driver"><Trash2 size={22}/></button>
               </div>
             ))}
             {db.drivers.length === 0 && <div className="col-span-full py-20 text-center border-2 border-dashed border-white/5 rounded-[3rem] text-slate-500 uppercase tracking-widest text-xs font-bold">No drivers registered yet.</div>}
          </div>
        )}

        {/* VENDORS LIST */}
        {activeTab === 'Vendors' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
             {db.vendors.map(v => (
               <div key={v.id} className="bg-white/[0.03] border border-white/5 p-8 rounded-[2rem] flex justify-between items-center group hover:border-white/10 transition-all">
                 <div>
                    <div className="text-3xl font-black text-white tracking-tighter uppercase">{v.name}</div>
                    <div className="text-sm text-slate-500 mt-1 uppercase font-bold tracking-widest">{v.service} <span className="mx-2">|</span> <span className="text-emerald-500">{v.phone}</span></div>
                 </div>
                 <button type="button" onClick={() => deleteItem('vendors', v.id)} className="text-slate-700 hover:text-rose-500 p-3 hover:bg-white/5 rounded-xl transition-colors" title="Delete Vendor"><Trash2 size={22}/></button>
               </div>
             ))}
             {db.vendors.length === 0 && <div className="col-span-full py-20 text-center border-2 border-dashed border-white/5 rounded-[3rem] text-slate-500 uppercase tracking-widest text-xs font-bold">No vendors registered yet.</div>}
          </div>
        )}

        {/* TRANSACTIONS LIST (Monthly Segregation added) */}
        {activeTab === 'Transactions' && (
          <div className="space-y-8">
            
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white/[0.02] border border-white/5 p-6 rounded-[2rem]">
               <div className="flex items-center gap-4">
                 <Filter className="text-slate-500" size={20} />
                 <input 
                   type="month" 
                   value={filterMonth}
                   onChange={(e) => setFilterMonth(e.target.value)}
                   className="bg-[#020617] border border-white/10 p-3 rounded-xl text-white outline-none focus:border-emerald-500 font-mono text-sm uppercase tracking-widest cursor-pointer"
                 />
               </div>
               <div className="flex gap-6 text-sm font-black uppercase tracking-widest">
                 <div className="text-emerald-400">IN: ₹{stats.moIncome.toLocaleString()}</div>
                 <div className="text-rose-400">OUT: ₹{stats.moExpense.toLocaleString()}</div>
               </div>
            </div>

            <div className="bg-white/[0.02] border border-white/5 rounded-[3rem] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left whitespace-nowrap">
                  <thead className="bg-white/[0.01] border-b border-white/5 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    <tr>
                      <th className="p-8">Date</th>
                      <th className="p-8">Type</th>
                      <th className="p-8">Vehicle</th>
                      <th className="p-8">Account/Method</th>
                      <th className="p-8">Detail</th>
                      <th className="p-8 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {stats.moTxs.length === 0 && (
                      <tr>
                        <td colSpan="6" className="p-12 text-center text-slate-500 font-bold tracking-widest text-xs uppercase">No transactions for {new Date(filterMonth).toLocaleString('default', { month: 'long', year: 'numeric'})}.</td>
                      </tr>
                    )}
                    {stats.moTxs.map(tx => (
                      <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="p-8 text-xs font-mono text-slate-500">{tx.date}</td>
                        <td className={`p-8 font-black uppercase text-[10px] tracking-widest ${tx.type === 'Income' ? 'text-emerald-500' : tx.type === 'Fuel' ? 'text-amber-500' : 'text-sky-500'}`}>
                          {tx.type}
                        </td>
                        <td className="p-8 font-bold text-white uppercase tracking-tight">{tx.reg}</td>
                        <td className="p-8 text-xs text-slate-400 font-bold uppercase tracking-widest">
                          {tx.account} <span className="text-slate-600 block text-[9px] mt-1.5">{tx.method}</span>
                        </td>
                        <td className="p-8 text-xs text-slate-400 max-w-xs truncate">{tx.details || '-'}</td>
                        <td className={`p-8 text-right font-black font-mono text-lg ${tx.type === 'Income' ? 'text-emerald-500' : 'text-slate-200'}`}>
                          {tx.type === 'Income' ? '+' : '-'}₹{tx.amount.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* --- ADD MODALS --- */}
      {activeModal === 'addMoney' && (
        <Modal title="Add New Account" onClose={() => setActiveModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); addItem('accounts', { name: e.target.name.value, type: e.target.type.value, balance: parseFloat(e.target.bal.value) }) }} className="space-y-4">
             <input name="name" placeholder="Bank Name (e.g. HDFC Current)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500" required />
             <select name="type" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-slate-400 outline-none focus:border-emerald-500 appearance-none">
               <option>Bank Account</option><option>Physical Cash</option><option>UPI / GPay</option>
             </select>
             <input name="bal" type="number" placeholder="Starting Balance (₹)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-emerald-400 font-black outline-none focus:border-emerald-500 text-lg placeholder:text-slate-600 placeholder:font-normal" required />
             <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-5 rounded-2xl uppercase tracking-widest text-xs mt-4">Save Account</button>
          </form>
        </Modal>
      )}

      {activeModal === 'addVehicles' && (
        <Modal title="Add New Vehicle" onClose={() => setActiveModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); addItem('vehicles', { reg: e.target.reg.value.toUpperCase(), model: e.target.model.value, odo: e.target.odo.value }) }} className="space-y-4">
             <input name="reg" placeholder="Reg Number (e.g. GJ-10-XX-1234)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold" required />
             <input name="model" placeholder="Model (e.g. Tata Prima)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-slate-300 outline-none focus:border-emerald-500 uppercase" required />
             <input name="odo" type="number" placeholder="Current Odo (KM)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white font-mono outline-none focus:border-emerald-500" required />
             <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-5 rounded-2xl uppercase tracking-widest text-xs mt-4">Save Vehicle</button>
          </form>
        </Modal>
      )}

      {activeModal === 'addDrivers' && (
        <Modal title="Add New Driver" onClose={() => setActiveModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); addItem('drivers', { name: e.target.name.value, license: e.target.license.value, phone: e.target.phone.value }) }} className="space-y-4">
             <input name="name" placeholder="Driver Name" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold" required />
             <input name="license" placeholder="License Number" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-slate-300 outline-none focus:border-emerald-500 uppercase" required />
             <input name="phone" placeholder="Contact Number" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white font-mono outline-none focus:border-emerald-500" required />
             <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-5 rounded-2xl uppercase tracking-widest text-xs mt-4">Save Driver</button>
          </form>
        </Modal>
      )}

      {activeModal === 'addVendors' && (
        <Modal title="Add New Vendor" onClose={() => setActiveModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); addItem('vendors', { name: e.target.name.value, service: e.target.service.value, phone: e.target.phone.value }) }} className="space-y-4">
             <input name="name" placeholder="Vendor / Garage Name" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold" required />
             <input name="service" placeholder="Service Type (e.g. Mechanic, Fuel)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-slate-300 outline-none focus:border-emerald-500 uppercase" required />
             <input name="phone" placeholder="Contact Number" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white font-mono outline-none focus:border-emerald-500" required />
             <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-5 rounded-2xl uppercase tracking-widest text-xs mt-4">Save Vendor</button>
          </form>
        </Modal>
      )}

      {/* LOG ENTRY MODAL */}
      {activeModal === 'masterEntry' && (
        <Modal title={`Log ${entryType}`} onClose={() => setActiveModal(null)}>
          <div className="flex gap-2 p-1.5 bg-[#020617] rounded-2xl border border-white/5 mb-6">
             {['Fuel', 'Service', 'Income'].map(t => (
               <button type="button" key={t} onClick={() => setEntryType(t)} className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${entryType === t ? 'bg-emerald-500 text-slate-950 shadow-xl shadow-emerald-500/20' : 'text-slate-500 hover:text-white hover:bg-white/5'}`}>{t}</button>
             ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); handleTransaction(new FormData(e.target)); }} className="space-y-4">
             <input name="date" type="date" defaultValue={new Date().toISOString().split('T')[0]} className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 font-mono text-sm" required />
             
             <select name="vehicleId" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold text-sm appearance-none">
               <option value="" className="text-slate-500 font-normal">Select Vehicle (Optional)</option>
               {db.vehicles.map(v => <option key={v.id} value={v.id}>{v.reg}</option>)}
             </select>

             {entryType === 'Fuel' && (
               <div className="grid grid-cols-2 gap-4">
                 <input name="prevKms" type="number" placeholder="Prev Odo" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 font-mono" required />
                 <input name="currKms" type="number" placeholder="Curr Odo" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 font-mono" required />
                 <input name="liters" type="number" step="0.01" placeholder="Liters" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 font-mono" required />
                 <input name="pump" placeholder="Station Name" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold" />
               </div>
             )}

             {entryType === 'Service' && (
               <div className="grid grid-cols-2 gap-4">
                 <input name="serviceKm" type="number" placeholder="Service KM" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 font-mono" required />
                 <input name="billNo" placeholder="Bill Number" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold" />
                 <input name="details" placeholder="What was done?" className="col-span-2 bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500" />
               </div>
             )}

             {entryType === 'Income' && (
                <div className="grid grid-cols-1 gap-4">
                  <input name="details" placeholder="Income Source / Notes" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500" />
                </div>
             )}

             <div className="grid grid-cols-2 gap-4">
               <input name="amount" type="number" placeholder="Amount (₹)" className="bg-[#020617] border border-white/10 p-5 rounded-2xl font-black text-emerald-400 text-xl outline-none focus:border-emerald-500 placeholder:text-slate-600 placeholder:font-normal" required />
               <select name="method" className="bg-[#020617] border border-white/10 p-5 rounded-2xl text-xs uppercase font-bold tracking-widest text-white outline-none focus:border-emerald-500 appearance-none">
                 <option>Immediate (Paid)</option><option>Khata (Pay Later)</option>
               </select>
             </div>

             <select name="accountId" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold text-sm appearance-none" required>
               <option value="" className="text-slate-500 font-normal">Paid From / To Account</option>
               {db.accounts.map(a => <option key={a.id} value={a.id}>{a.name} (₹{a.balance.toLocaleString()})</option>)}
             </select>
             
             {entryType !== 'Income' && (
                <input name="vendor" placeholder="Garage/Station Name (For Khata)" className="w-full bg-[#020617] border border-white/10 p-5 rounded-2xl text-white outline-none focus:border-emerald-500 uppercase font-bold text-sm" />
             )}

             <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-5 rounded-2xl uppercase tracking-[0.2em] text-[10px] mt-6">Confirm Entry</button>
          </form>
        </Modal>
      )}

      {/* FLOATING ACTION BUTTON */}
      <button type="button" onClick={() => setActiveModal('masterEntry')} className="fixed bottom-12 right-12 bg-white text-slate-950 px-8 py-5 rounded-[2rem] shadow-[0_20px_60px_rgba(255,255,255,0.1)] hover:scale-105 active:scale-95 transition-all flex items-center gap-3 group z-50">
        <div className="w-8 h-8 bg-slate-950/10 rounded-full flex items-center justify-center transition-colors group-hover:bg-emerald-500 group-hover:text-white">
          <Plus size={20} strokeWidth={3} />
        </div>
        <span className="text-[10px] font-black uppercase tracking-[0.3em]">Log Activity</span>
      </button>

    </div>
  );
};

export default App;
