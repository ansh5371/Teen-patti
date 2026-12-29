import { AnimatePresence, motion } from 'framer-motion';
import { takePhone } from '../lib/bots';
import { useStore } from '../lib/store';
import { Avatar } from './ornaments';

/** One-phone play: hides everything until the next person says they're holding it. */
export function Handover() {
  const to = useStore((s) => s.handover);
  return (
    <AnimatePresence>
      {to && (
        <motion.div role="dialog" aria-modal="true" aria-label={`Pass the phone to ${to.name}`} key={to.id}
          className="room fixed inset-0 z-[55] flex flex-col items-center justify-center px-6 text-center"
          initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease: 'easeOut' }}>
          {to.note && <p className="mb-6 text-lg text-gilt">{to.note}</p>}
          <Avatar name={to.name} avatar={to.avatar} size={112} />
          <p className="mt-6 text-xl text-mist">Pass the phone to</p>
          <h2 className="font-display mt-1 max-w-full text-5xl break-words text-gilt">{to.name}</h2>
          <button type="button" className="btn btn-gold mt-10 min-h-16 w-full max-w-sm text-xl" onClick={takePhone}>I'm {to.name}</button>
          <p className="mt-4 text-mist">Everyone else, look away.</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
