import { Link, useLocation, useNavigate } from 'react-router';
import { oneDeeper } from './returnState.js';

/** A link that notes the page it is on (`state.list`), for the ReturnLink of the page it opens. */
export function ListLink(props) {
  return <Link {...props} state={{ list: useLocation().pathname }} />;
}

/**
 * A link that goes BACK when it names the list this page was opened from (see ListLink), so the browser shows the list with the filter and position it had.
 * A link to another view of the same page (a version of a document) carries the note on. Any other link, or a click that asks for a new tab, is a plain link.
 */
export function ReturnLink(props) {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const goBack = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(-(state.steps ?? 1));
  };
  if (state?.list === props.to) return <Link {...props} onClick={goBack} />;
  if (props.to === pathname + search) return <Link {...props} state={state} />; // the view on screen: the router replaces it, so nothing gets deeper
  return <Link {...props} state={props.to.split('?')[0] === pathname ? oneDeeper(state) : undefined} />;
}
