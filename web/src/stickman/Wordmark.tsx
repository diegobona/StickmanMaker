import { brandName } from '../studio/site'
import './wordmark.css'

export function Wordmark() {
  const split = brandName.indexOf(' ')
  return <strong className="sm-brand">
    <img src="/brand/mark.svg" alt="" width="46" height="44" />
    <span>{split < 0 ? brandName : <>{brandName.slice(0,split)} <b>{brandName.slice(split+1)}</b></>}</span>
  </strong>
}
