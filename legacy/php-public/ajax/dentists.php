<?php
require "../../app/models/Dentist.php";
echo json_encode(Dentist::byBranch($_GET['branch']));
